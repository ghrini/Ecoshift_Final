<h1 align="center"><a href="https://ecoshift-final-8dsi.vercel.app/">Try EcoShift: ecoshift-final-8dsi.vercel.app</a></h1>

<p align="center"><img src="public/images/logo-512.png" width="96" alt="EcoShift logo"></p>

<h1 align="center">EcoShift</h1>

<p align="center"><img src="public/images/action-simulation.jpg" width="900" alt="The EcoShift simulator: the example farm map and the chat answering a what-if about the 2012 drought."></p>

**Test next season's crop choice before you plant it, anywhere in the world.** EcoShift replays each choice through past seasons of NASA POWER daily weather (1982 to 2025) on the soil at your spot. U.S. corn and soybeans use a model fitted on Iowa harvests; every other crop and country uses a FAO water-balance model of 20 crops.

**Use it to compare plans under past weather, not to predict a harvest.** The U.S. model was built and tested for the Corn Belt. Elsewhere, a [worldwide check](#worldwide-check) found the harvest swings mostly worse than simply following the usual yield trend.

Built for the 2026 NASA Space Apps Challenge, **"Field Shift: Adapting Farms with NASA Data"**.

| | |
|---|---|
| **Live site** | https://ecoshift-final-8dsi.vercel.app/ |
| **Challenge** | https://www.spaceappschallenge.org/2026/challenges/adapting-farms-with-nasa-data/ |
| **Validation** | [`simulator-source/VALIDATION.md`](simulator-source/VALIDATION.md) |
| **Data provenance** | [`simulator-source/DATA_NOTES.md`](simulator-source/DATA_NOTES.md) (every raw download with its URL and SHA-256) |
| **Saved evidence** | [`docs/evidence/`](docs/evidence/) (real responses from the live checks) |
| **License** | MIT |

This is a working prototype. Simulation results are estimates for comparing options, not guaranteed predictions; confirm planting decisions with local agronomic advice.

---

## Contents

1. [What It Does](#what-it-does)
2. [Try It In Two Minutes](#try-it-in-two-minutes)
3. [Architecture](#architecture)
4. [The Crop Model](#the-crop-model)
5. [How Well It Works: Validation](#how-well-it-works-validation)
6. [NASA Data](#nasa-data)
7. [Partner And Other Data](#partner-and-other-data)
8. [Your Real Fields: The Import Pipeline](#your-real-fields-the-import-pipeline)
9. [Field Conditions](#field-conditions)
10. [Field Health From Sentinel-2](#field-health-from-sentinel-2)
11. [The Ten Helpers](#the-ten-helpers)
12. [Languages](#languages)
13. [The Farm Map](#the-farm-map)
14. [API Reference](#api-reference)
15. [Run It Locally](#run-it-locally)
16. [Configuration](#configuration)
17. [Tests](#tests)
18. [Deploying](#deploying)
19. [Repository Layout](#repository-layout)
20. [Privacy: What Leaves The Browser](#privacy-what-leaves-the-browser)
21. [Credits And Licenses](#credits-and-licenses)

---

## What It Does

Farmers choose next year's crops months ahead, before anyone knows the weather, and a wrong choice only shows at harvest: in the 2012 drought, Iowa's corn harvest was 76% of its long-term trend. EcoShift asks a different question than a forecast: **how would each plan have done in every one of the last 44 real seasons?**

The site has four tabs:

- **Home**: how it works in four steps, screenshots of the tool (including a farm in India), and whether it fits your farm.
- **Project Details**: three parts, How It Works, Data and Testing, with what works where, the data sources, the U.S. and worldwide checks, the limits and privacy.
- **Simulation**: the simulator itself (one self-contained page, `public/deepdive/index.html`):
  1. **Farm questionnaire**: short questions (location by address search or "use my location", fields, last crops, water, land, limits, money, priorities, buyers). Every question can be skipped, or the example farm loaded in one click.
  2. **Guided tutorial**: 11 steps through the simulator, with large text, keyboard controls, screen-reader support and an optional read-aloud voice.
  3. **The simulation**: crop choices for each field, replayed through past seasons and compared in harvest and, where prices exist, money; every season under See Details; a first sentence comparing your current plan with another one tried on the selected field; counts of bad years per field; a one-page printable plan; your own past yields set beside the model's figures (kept in your browser); a what-if chat; a 30-day outlook; field import (More, then Import Field); the farm map; Field Conditions with Field Health.
- **About Us**: the team, the challenge and the data credits.

### What Works Where

| Where | What you get |
|---|---|
| Any farm | Weather and soil for your spot, planting dates, 20 crops with harvest as a percent of normal, temperature checks on which crops can grow, 30-day forecast, field conditions |
| Outside the U.S. | Metric units, revenue in local currency from FAOSTAT national prices or your own, profit only when you enter costs |
| U.S. | USDA soil survey, county yields, the model fitted on Iowa harvests for corn and soybeans, a rough satellite bushel guide |
| Iowa counties | Dollar totals with Iowa State crop budgets, crop insurance estimate, cover crop cost-share |

The 20 crops are maize, spring wheat, winter wheat, rice, sorghum, millet, barley, oats, cereal rye, soybeans, groundnuts, dry beans, dry peas, lentils, chickpeas, potatoes, cassava, cotton, sunflowers and canola. Historical yield checks exist only for maize, wheat, rice and soybeans (worldwide) and for U.S. corn and soybeans (Iowa and 14 counties).

On the example farm in Story County, Iowa, the current plan gets about 99% of a normal crop in a typical season (2011 weather), but about 79% in a 2012-style drought and loses about $37,200, give or take about 10 points (the model's typical error for any one season).

<table>
  <tr>
    <td width="50%"><img src="public/images/action-simulation.jpg" alt="Asking a what-if in the simulator"><br><b>Ask a what-if.</b> "What if 2012 happens again?" replays that drought on every field.</td>
    <td width="50%"><img src="public/images/action-import.jpg" alt="The Import Field panel with three imported field outlines"><br><b>Import the field boundaries.</b> GeoJSON or KML; each field gets its own slope and soil; the farm shares one NASA POWER weather series.</td>
  </tr>
  <tr>
    <td><img src="public/images/action-conditions.jpg" alt="Field Conditions with warnings on a map"><br><b>Field Conditions.</b> Recent weather, soil, NASA fire detections and modelled soil wetness, and Sentinel-2 warnings pinned to the field.</td>
    <td><img src="public/images/action-health.jpg" alt="Field health scores from Sentinel-2"><br><b>Field health from space.</b> A season of Sentinel-2 images of corn and soybean fields turned into scores and advice.</td>
  </tr>
</table>

---

## Try It In Two Minutes

1. Open the [live site](https://ecoshift-final-8dsi.vercel.app/), click **Simulation**, then **Use The Example Farm**.
2. Play the season, then type **"what if 2012 happens again?"** in the chat. Under the answer, "How This Answer Was Made" lists the helpers that ran.
3. Open **More**, then **Import Field**, and click **Iowa sample**: three sample field outlines near Ames, Iowa (simple drawn shapes, not surveyed boundaries). Each gets its own slope and soil; the farm gets one NASA POWER weather series.
4. Switch the view to **Field Conditions**: NASA fire detections, NASA POWER modelled soil wetness, Sentinel-2 warnings pinned to the field, then Field Health below.

---

## Architecture

One Node.js handler (`server.js`, **no npm dependencies**) serves the site and every API route. The same handler runs as `node server.js` on any host or as the single Vercel function `api/index.js`. The simulator and its crop model run entirely in the browser; the server fetches and caches public data, runs the field checks and talks to Gemini.

```mermaid
flowchart LR
  subgraph Browser["Browser (public/)"]
    Q[Questionnaire] --> E[Crop model<br/>engine.js]
    C[Chat rules<br/>chat.js] --> E
    E --> A[Analysis and verdicts<br/>analysis.js]
    A --> V[Field view, farm map,<br/>44-season strip]
  end
  subgraph Server["server.js (node server.js, or Vercel api/index.js)"]
    F[farmfit.js<br/>fit, outlook, geocode]
    G[fieldgeo.js<br/>field import]
    L[fieldlive.js + fieldsat.js + fieldfire.js<br/>near-real-time]
    H[fieldhealth.js<br/>Sentinel-2 season]
    AI[chatai.js and prompts<br/>Gemini helpers]
    M[farmmap.js<br/>Python converter]
    CD[cropdata.js<br/>crop records]
  end
  Browser <--> Server
  F --> NP[(NASA POWER)]
  G --> NP
  G --> DEM[(Copernicus GLO-30)]
  G --> NRCS[(USDA NRCS soils)]
  G --> NASS[(USDA NASS yields)]
  L --> GIBS[(NASA GIBS fire)]
  L --> S2[(Sentinel-2 L2A COGs)]
  L --> OM[(Open-Meteo: ECMWF, ERA5-Land, CAMS)]
  L --> WC[(ESA WorldCover)]
  L --> ISRIC[(ISRIC SoilGrids)]
  H --> S2
  AI --> GEM[(Google Gemini)]
  M --> NAIP[(USDA NAIP / EOX Sentinel-2 cloudless)]
  CD --> FILES[(GGCMI, GDHY, FAOSTAT files)]
```

Design rules that run through the code:

- **Deterministic numbers.** The harvest and dollar figures in the results come from the crop model. The AI can change its inputs within set limits, and can discuss the numbers in its own words.
- **Everything degrades gracefully.** With no AI key, no Python or a slow outside service, the rest keeps working and the page says what is missing.
- **Every constant is tagged** `SOURCED` (cited), `FITTED` (fitted to USDA yields, with the script) or `DESIGN` (a team choice to be checked).
- **Raw data is pinned.** Every download behind the built-in data is listed with its URL and SHA-256 in `simulator-source/raw/HASHES.txt`.

---

## The Crop Model

`simulator-source/src/engine.js` replays one real NASA POWER season through each field, day by day, and reports weekly. It is synchronous and makes no network calls.

There are two models. The first, for U.S. corn and soybeans (with rye and oats), is described here. The second is described under Other Crops And Other Countries.

**Water.** A FAO-56 daily soil-water balance over a 1.5 m profile in two layers: the root zone, which deepens as the crop grows, and the soil below the roots, which is refilled by drainage and taken into the root zone as roots reach it. Reference evapotranspiration is FAO-56 Penman-Monteith from NASA POWER temperature, dew point, wind and CERES sunlight. Crop water use is ET₀ × Kc, with Kc mid 1.20 for corn and 1.15 for soybean (FAO-56 Table 12) and the FAO-56 depletion adjustment `p = p_tab + 0.04 × (5 − ETc)`. A surface evaporation layer (REW 9 mm, TEW 25 mm, FAO-56 Table 19) decides when a field is dry enough to plant. Each season starts 75% full on 16 November; carrying the previous season's water over was tested in every fold and gave the same error.

**Growth.** Crop stages follow growing degree days (corn V6 475, R1 1420, R6 2700, from central-Iowa extension tables), with the hybrid and variety matched to the location's season length. Planting waits for a workable field: warm enough, under 5 mm of rain over two days and no hard frost. Late planting follows the Iowa State planting-date curve and needs about 6.8 fewer degree days per day of delay (Purdue).

**Yield**, as a percent of a normal crop:

```
Yield % = 100 × (Sw / median Sw)^gamma × (fill / median fill)^eDur × PD × Yf × Yrot × Ycc / norm

Sw   = Yw × Yh × Yww   water stress weighted by stage (FAO-33 Ky, corn flowering 1.50), heat, waterlogging
fill = length of grain fill; warmer seasons fill faster and shorter
PD   = planting-date multiplier (Iowa State), Yf = frost (UNL CropWatch stage losses)
Yrot = rotation effect (Iowa State budgets: corn after corn about −8%), Ycc = cereal rye before corn (ISU, −4.1%)
norm = the median season of the baseline rotation, so the median season = 100
```

The three weather exponents (`gamma`, `b`, `eDur`) are **fitted** by `tools/validate.py` with leave-one-year-out against USDA NASS Iowa yields. The heat slope `b` fits to 0: heat damage is not identifiable from the yield record, so the warming slider uses a published floor (Zhao et al. 2017, PNAS) and says so. Money comes from Iowa State University crop budgets and USDA prices; the farmer can set their own prices.

<p align="center"><img src="docs/images/season-strip.jpg" width="900" alt="The example farm drawn through one season, April to October: fields change colour as crops emerge, grow, ripen and are harvested."><br><sub>One simulated season on the example farm: the fields are painted week by week from the model's own growth stages.</sub></p>

### Other Crops And Other Countries

Every field outside the U.S., and any field with another crop, uses `simulator-source/src/croplib.js`. The crops are modelled from water alone: the FAO-56 soil-water balance with each crop's FAO-56 coefficients and the FAO-33 yield response, on the farm's own weather and soil, with GGCMI planting dates, GDHY or FAOSTAT normal yields, FAOSTAT farm-gate prices and published preceding-crop effects. A temperature check (FAO AquaCrop, AEZ and frost thresholds) decides which crops are offered. These figures are **not fitted to harvests**, and a worldwide check found their year-to-year swings no better than the usual yield trend in most places (`VALIDATION.md`, "Worldwide Check"). Sources and method: `simulator-source/DATA_NOTES.md` ("Global Crops", "Global Method").

**What it compares.** For each U.S. corn or soybean field: corn, soybeans, corn after corn, soybeans after soybeans, cereal rye before corn or soybeans, and oats with a summer cover crop. Each option reports harvest and profit in a typical season and in the worst seasons, how many of the 44 seasons it beat the current plan, the evidence, the extra work and the information gaps.

---

## How Well It Works: Validation

Full method and tables: [`simulator-source/VALIDATION.md`](simulator-source/VALIDATION.md). Weather is the NASA POWER grid cell over Story County, Iowa; harvests are USDA NASS Iowa state yields; every season is scored with settings fitted without it.

| Corn, 1982 to 2025 | Correlation | Error (points of a normal crop) | Trend-only error |
|---|---|---|---|
| All 44 seasons | **0.48** | 9.9 | 11.3 |

<p align="center"><img src="docs/images/validation-corn.png" width="900" alt="Real Iowa corn harvests against the model, 1982 to 2025, with the 1988 and 2012 droughts marked."><br><sub>Real Iowa corn harvests (USDA NASS) against the model, each season predicted with that season left out of the fitting.</sub></p>

- **It catches the big droughts**: 1988 and 2012 are two of its three worst seasons, scored without ever seeing those years.
- Its error over all 44 seasons (9.9 points) is lower than that of the long-term yield trend alone (11.3 points).

**Checked from space.** NASA Terra MODIS 16-day NDVI (via NASA GIBS, 250 m) over Story County cropland, 2000 to 2025, tracks the real Story County corn harvests (correlation **0.61**), so it is an independent check. The satellite and the model both show the 2012 drought: the satellite saw the crop peak early, on 11 July, and fade in August. Script: `simulator-source/tools/satellite_check.py`.

<p align="center"><img src="docs/images/satellite-check.png" width="900" alt="MODIS peak greenness, the model's corn yield and the real Story County corn harvest, 2000 to 2025, each as a percent of normal."><br><sub>NASA Terra MODIS peak greenness, the model and the real Story County corn harvest, 2000 to 2025.</sub></p>

**Checked in 14 counties.** The same model, with the settings fitted on Iowa and nothing refitted, was scored against each county's own USDA NASS yields (41 to 44 seasons each, the county's own NASA POWER weather and NRCS soil). Its error is smaller than the trend line's in 14 of 14 counties for corn and 13 of 14 for soybeans, by a small margin (median skill 0.14 and 0.11). It does best in Dane County, Wisconsin (corn skill 0.29) and Champaign County, Illinois (0.21). It is worse than the trend for O'Brien County, Iowa soybeans (-0.05), nearly flat in Christian County, Kentucky, and close to the trend line in ordinary seasons in about half the counties. Every county, good and bad, is in [`VALIDATION.md`](simulator-source/VALIDATION.md#multi-county-validation-14-counties). Script: `simulator-source/tools/validate_counties.py`.

<p align="center"><img src="docs/images/validation-counties.png" width="900" alt="Skill against a trend-only guess in 14 counties, corn and soybeans, with 95% intervals."><br><sub>Skill against the trend line in 14 counties (0 = no better than the trend), Iowa-fitted model, no refit.</sub></p>

### Worldwide Check

The crop library was run at 301 places (415 cell and crop pairs; 375 could be scored) against GDHY gridded yields, 1981 to 2016. In most of them it was **further from the record than the usual yield trend**: median skill -0.13, 90 of 375 (24%) above zero, 17 (5%) clearly above and 141 (38%) clearly below. It does carry some signal about which years were bad (median r 0.21 over the pairs; on average 1.45 of the 5 worst years matched, against 0.8 by chance). GDHY is itself an estimate, and the model was run without irrigation. Full tables: [`VALIDATION.md`](simulator-source/VALIDATION.md#worldwide-check-gdhy-1981-2016).

<p align="center"><img src="public/images/validation-global.svg" width="900" alt="Median skill of the crop library against GDHY yields, by region and crop. Most are below zero, meaning worse than following the yield trend."></p>

The site's Project Details tab shows the U.S. charts and this one.

---

## NASA Data

| Data set | Product and version | Parameters | Used for |
|---|---|---|---|
| **NASA POWER** daily point API | v2.10.3, AG community; built from NASA GMAO **MERRA-2**, with NASA **SRB** and **CERES** SYN1deg sunlight (none before 1984) | T2M_MAX, T2M_MIN, T2M, T2MDEW, RH2M, WS2M, ALLSKY_SFC_SW_DWN, PRECTOTCORR, PS | Every season replayed: for the 14 built-in counties, each typed farm and each imported farm (one series for the farm, a grid of about 0.5°) |
| NASA POWER climatology | monthly normals | as above | Shifting a county's daily weather to a farm's own spot |
| NASA POWER soil wetness | MERRA-2 GWETROOT, GWETTOP | 0 = dry, 1 = saturated | The model check (long record) and today's soil wetness against the 2001 to 2025 normal for the same two weeks (near-real-time) |
| **NASA GIBS**: MODIS Terra NDVI | `MODIS_Terra_L3_NDVI_16Day`, 250 m | NDVI | The independent check of the model (2000 to 2025) |
| **NASA GIBS**: VIIRS and MODIS thermal anomalies | `VIIRS_SNPP_Thermal_Anomalies_375m_All`, `VIIRS_NOAA20_Thermal_Anomalies_375m_All`, `MODIS_Combined_Thermal_Anomalies_All` | active fire, day and night | Confirming or softening each Sentinel-2 burned-ground warning; a 14-day fire line for the fields |

The fire layers are read as small PNG map images over each field (plus about 400 m) and decoded by our own PNG reader in `fieldfire.js` (zlib inflate, all five scanline filters, RGB/RGBA/grey/palette with transparency). They are map pixels, not FIRMS point records.

Without NASA POWER there is nothing to replay: it is the input to every simulation. If NASA POWER does not answer for a typed or imported farm, the server falls back to Copernicus ERA5 and says so on the page.

---

## Partner And Other Data

| Source | Used for |
|---|---|
| Copernicus **Sentinel-2 Level-2A** (ESA), via the Element 84 Earth Search STAC catalog and the public Cloud Optimized GeoTIFFs on AWS (us-west-2) | Field health, burned ground, bare soil, weak growth zones |
| **Copernicus DEM GLO-30** (30 m), public AWS bucket | Each field's slope, height and low spots |
| **ESA WorldCover 2021** (10 m, from Sentinel-1 and Sentinel-2) | Ponds, streams and wetlands in and around each field |
| **ECMWF IFS**, **Copernicus ERA5 / ERA5-Land**, **CAMS**, through Open-Meteo (CC BY 4.0) | Weather now, past 7 days and next 3; soil moisture; air quality; backup weather; the 30-day outlook |
| **GGCMI Phase 3** crop calendar v1.01 (Jägermeyr et al. 2021, CC BY 4.0) | Planting and harvest dates for 0.5° cells |
| **GDHY** v1.2+v1.3 aligned (Iizumi and Sakai, CC BY 4.0) | Normal harvest of maize, wheat, rice, soybeans; the worldwide check |
| **FAOSTAT** (FAO, CC BY 4.0) | National yields, harvested area and farm-gate prices |
| **FAO-56 and FAO-33** crop tables | Crop coefficients, rooting depth, yield response to water |
| **FAO AquaCrop manual** v7.3, **FAO and IIASA AEZ** (Kenya study), **FAO frost protection** guide | Temperature needs of crops |
| **Zhao et al. 2022** (CC BY 4.0) and **Mudare et al. 2025** (CC BY-NC-ND 4.0), Nature Communications | Effect of the crop grown before |
| **USDA NRCS** Soil Data Access | Water each soil holds (aws0150wta), drainage class, slope; the soil water bucket |
| **USDA NASS** Quick Stats | County and state yields: the farm's normal harvest and the validation |
| **ISRIC SoilGrids** 250 m | Soils outside the US; organic carbon, nitrogen, pH and CEC for near-real-time conditions |
| **USDA NAIP** via USGS, **Sentinel-2 cloudless 2020** by EOX | The aerial picture the farm map is drawn from |
| Iowa State University crop budgets, USDA prices, RMA volatility, Iowa cost-share | U.S. corn and soybean money |
| Photon (OpenStreetMap), US Census geocoder, FCC Area API | Finding the farm and its county |
| **Google Gemini** | The optional AI helpers (farm fit, chat, outlook note, translation) |

---

## Your Real Fields: The Import Pipeline

`fieldgeo.js`, `POST /api/fieldconditions`. A farmer drops a GeoJSON or KML file (for example from geojson.io, Google Earth or QGIS), or clicks **Iowa sample** / **California sample**. Up to four fields are used (the four largest); a `name` property names a field and a `crop` property sets its crop (a crop outside the list of 20 stays on the map as not modelled). Fields are 0.25 to 5000 acres.

```mermaid
sequenceDiagram
  participant B as Browser (fieldimport.js)
  participant S as fieldgeo.js
  B->>S: field outlines (WGS84 polygons)
  S->>S: clean rings, geodesic area, interior point per field
  par in parallel
    S->>S: NASA POWER daily, 44 seasons at the middle of the farm (cached 30 days)
    S->>S: Copernicus GLO-30 cells inside each outline (HTTP range reads)
    S->>S: USDA NRCS soil (SoilGrids outside the U.S.) at a point inside each field
    S->>S: USDA NASS normal yield for the fields' county (U.S. only)
  end
  S->>S: FAO-56 Penman-Monteith ET0 per day (Hargreaves if a value is missing)
  S-->>B: a farm the simulator runs exactly like a built-in county
```

<p align="center"><img src="public/images/action-import.jpg" width="820" alt="The Import Field panel with three imported field outlines near Ames, Iowa, now running in the simulator."></p>

- **Weather:** NASA POWER first (`nasaPowerWeather`); only if it does not answer, Copernicus ERA5 / ERA5-Land from Open-Meteo's archive (`farmWeather`). Checked against the built-in Story County data: 869 mm against 867 mm of seasonal rain, and the same ET₀.
- **Terrain:** the GLO-30 Cloud Optimized GeoTIFF is read with HTTP range requests, only the tiles over the fields, and averaged over every 30 m cell inside each outline.
- About 30 seconds on a cold cache, a few seconds once cached.

---

## Field Conditions

Recent and near-real-time readings for the fields. `fieldlive.js`, `fieldsat.js`, `fieldfire.js`, `POST /api/liveconditions`. The third view of the Simulation panel. It shows how fresh each source is, checks again every 15 minutes while open, and pins each warning to a numbered spot on a small map of the fields.

| What it shows | Source | How fresh |
|---|---|---|
| Air temperature, humidity, wind, rain (past 7 days, next 3) | ECMWF IFS | Hourly |
| Air quality: PM2.5, desert dust, UV | Copernicus CAMS | Hourly |
| Topsoil and root-zone moisture | Copernicus ERA5-Land | About 5 days behind |
| Root-zone and topsoil wetness against normal | NASA POWER (MERRA-2) | About 3 days behind |
| Active fire over or near each field | NASA VIIRS and MODIS via NASA GIBS | Daily, last 14 days |
| Burned ground, bare soil, weak growth zones | Copernicus Sentinel-2 (10 to 20 m) | A new pass every 2 to 5 days |
| Ponds, streams and wetlands | ESA WorldCover 10 m | 2021 map |
| Low spots where water gathers | Copernicus GLO-30 | Fixed |
| Soil fertility: organic carbon, nitrogen, pH, CEC | ISRIC SoilGrids 250 m | Fixed |

<p align="center"><img src="public/images/action-conditions.jpg" width="820" alt="Field Conditions: freshness of each source, weather, soil moisture, air quality, and numbered warnings on a map of the fields."></p>

**Burned ground.** Two Sentinel-2 images of the same tile are compared. A pixel counts when the Normalized Burn Ratio `NBR = (B8A − B12) / (B8A + B12)` was at least 0.15 before, is below −0.10 now, dropped by at least 0.27 (dNBR, a threshold from forest-fire work), and the near-infrared is dark like char (below 0.17). Only scene-classification classes 4, 5 and 6 (vegetation, bare soil, water) count as clear, and pixels within 40 m of cloud, shadow, snow or no-data in either image are left out. Because bare soil after harvest can pass this test, every warning is then checked against NASA's fire detections: "confirmed by fire" when NASA saw fire there in the burn window, otherwise "possible burned ground or bare soil after harvest, check on the ground". Tested near Patiala, Punjab, in the stubble-burning season: four patches of about 6 to 8 acres, with NASA MODIS fire on 3 and 5 November 2026 ([evidence](docs/evidence/burn-check-nasa-2026-11-16.json)).

**Time limits.** Every source has a 40-second deadline and the NASA fire and soil checks a 12-second budget (6 seconds more for the burn confirmation), so the answer always comes back inside a host's request limit; a late source is listed as "did not answer in time" and the rest still shows.

---

## Field Health From Sentinel-2

`fieldhealth.js`, `POST /api/fieldhealth`. For corn and soybean fields only. The clearest Sentinel-2 image of each field in every 8 days of the season (about 20 to 25 images) becomes a time series, downloadable as CSV.

| Index | Formula (Sentinel-2 bands) | Read as |
|---|---|---|
| NDVI | (B8A − B4) / (B8A + B4) | Canopy greenness |
| NDRE | (B8A − B5) / (B8A + B5) | Chlorophyll / nitrogen, against the field's own best 10% |
| NDMI | (B8A − B11) / (B8A + B11) | Water in the leaves |
| Red-edge position (S2REP) | 705 + 35 × ((B4 + B7)/2 − B5) / (B6 − B5) nm (Frampton et al. 2013) | Leaf chlorophyll and structure |
| SAVI, LAI, cover | SAVI = 1.5 (B8A − B4) / (B8A + B4 + 0.5); LAI = −ln((0.69 − SAVI) / 0.59) / 0.91; cover = ((NDVI − 0.15) / 0.75)² | Leaf area (empirical, rough), ground cover |
| Uniformity | NDVI 10th and 90th percentiles and coefficient of variation | How even the field is |

<p align="center"><img src="public/images/action-health.jpg" width="820" alt="Field health from Sentinel-2: scores for canopy, nitrogen, moisture, leaf structure and uniformity, a rough yield guide and prioritised advice."></p>

Reflectance scale and offset follow the Sentinel-2 processing baseline 04.00 (the −1000 offset after January 2022, honouring `earthsearch:boa_offset_applied`).

From the series: growth stage (degree days since planting, checked against the greenness curve), growth momentum, scores for canopy, nitrogen, moisture, leaf structure and uniformity, a **health index** (0 to 100), a quality score, likely causes and advice ranked by priority for irrigation, nutrition, soil moisture and uniformity. Phosphorus cannot be read from orbit, so the page asks for a soil test instead of guessing. The red-edge nitrogen check cannot see a field that is short everywhere, so nitrogen advice says to confirm with a soil nitrate or tissue test first.

The bushel figure (U.S. fields only) is labelled a **rough guide, not yet checked against real harvests**: county normal × (0.55 + 0.5 × health index / 100), with a design range of 0.85 to 1.15 times. These are rules on published indices, not a model trained on harvests. Evidence: [`docs/evidence/field-health-iowa-nasa-2026-11-16.json`](docs/evidence/field-health-iowa-nasa-2026-11-16.json).

---

## The Ten Helpers

EcoShift has ten parts, each with one job; the page hands results from one to the next. They are not agents that talk to each other or decide on their own. Six are plain code; four use Google Gemini, and code limits the settings the AI can change.

| # | Helper | Type | Job |
|---|---|---|---|
| 1 | Questionnaire | Plain code | Learns the farm: location, fields, last crops, water, land, limits, goals |
| 2 | Farm-Fit Helper | Gemini | Reads the answers about drainage, tiles and slope and proposes small changes: soil water-holding −15% to +10%, normal harvest ±10% (capped in code) |
| 3 | Crop Model | Plain code | Replays past NASA POWER seasons on each field |
| 4 | Adviser | Plain code | Ranks every option by average profit and worst-season results, with evidence, extra work and gaps |
| 5 | Chat Assistant | Plain code + Gemini | Rules turn known what-ifs into simulator actions; anything else goes to Gemini |
| 6 | Field Importer | Plain code | Reads field outlines and fetches their weather, terrain, soil and yields |
| 7 | Satellite Reader | Plain code | Reads only the Sentinel-2 pixels over the fields, plus NASA's fire check |
| 8 | Outlook Explainer | Gemini | Turns the 30-day forecast numbers into a short note |
| 9 | Translator | Gemini | Shows the simulator in the farmer's language |
| 10 | Map Maker | Image processing (Python, OpenCV) | Draws the farm map from aerial pictures and finds the fields |

**The chat path**, with the trace the farmer sees under every answer:

```mermaid
flowchart LR
  T[Farmer types a what-if] --> R{Chat Rules<br/>chat.js}
  R -- understood --> CM[Crop Model replays 44 seasons]
  R -- not understood --> GA[Gemini Adviser<br/>structured JSON, closed list of settings]
  GA --> CC{Code Check<br/>clamp or reject each change}
  CC --> CM
  CM --> AN[Analysis compares the plans]
  AN --> TR["How This Answer Was Made: Chat Rules → Crop Model → Analysis"]
```

Guardrails:

- Gemini answers to a JSON schema and may only propose settings from a fixed list; the browser clamps out-of-range values and rejects anything else, and the crop model computes every number.
- The prompts carry the validation facts and tell the AI to say no more than those. A prompt cannot guarantee what an AI writes.
- Per-visitor rate limits on every AI route (see [API Reference](#api-reference)).
- Without a key, the rule chat, the model and every non-AI feature work the same; the farmer is told in plain words.
- A published check of the chat rules: `simulator-source/verify/chat_rules.json` (35 farmer questions with their expected actions), run with the 230 other chat cases (265 in all) in `verify/qa2/chat_test.js`.

---

## Languages

A language picker sits on the questionnaire's first screen and in the simulator's top bar: English, Spanish, Portuguese, French, Hindi, Chinese, Arabic, Swahili, Vietnamese, Ukrainian, or any other typed in. The simulator's screen text, chat answers and analysis included, is translated by Gemini through `POST /api/translate` in batches and kept in the farmer's browser, so each sentence is translated once (`simulator-source/src/i18n.js`). What the farmer types in the chat is put into English before the simulator reads it. Numbers, dates, units (°C, bu, acres, $) and the year strip are left as they are. The Home, Project Details and About Us tabs are not translated, right-to-left layout is not done for Arabic, and no native speaker has checked the translations. Without a key the page stays in English and says so.

---

## The Farm Map

`farmmap/` (Python, OpenCV, scikit-image) and `farmmap.js`. EcoShift downloads the same 1.6 km square around the farm from two public sources, a USDA NAIP aerial photo (about 1 m, US only) and the Sentinel-2 cloudless 2020 map by EOX (10 m), keeps the sharper picture, and turns it into a flat illustrated map of fields, crop rows, trees, roads and water. Image processing finds the four fields with no hand drawing, and the weekly results colour them as the season plays. The 14 county maps are built in (`simulator-source/tools/build_farmmaps.py`). Drawing a new map needs Python on the server; a conversion peaks at about 415 MB of memory.

<p align="center"><img src="docs/images/photo-to-map.jpg" width="900" alt="Left: a USDA NAIP aerial photo of the example farm. Right: the illustrated farm map EcoShift draws from it."></p>

---

## API Reference

All routes are handled by `server.js` (and on Vercel by `api/index.js`, which passes every `/api/...` request to the same handler). Limits are calls per visitor per 10 minutes; AI routes also share a total of 600 per 10 minutes.

| Method | Route | Purpose | Limit |
|---|---|---|---|
| GET | `/api/geocode?q=` | Address search and county lookup | 150 |
| POST | `/api/localfit` | Fit a built-in U.S. county to a farm's spot: climate, NRCS soils, NASS yields (+ Farm-Fit Helper) | 10 |
| GET | `/api/cropdata?lat=&lon=&crops=` | Calendar, yield, price and rotation records for one point | 60 |
| GET | `/api/climate?lat=&lon=` | NASA POWER monthly record for a point, 1981 to now (temperature, rain, root-zone wetness) | 60 |
| GET | `/api/outlook?` | 30-day outlook (Open-Meteo) | 60 |
| POST | `/api/outlooknote` | Outlook Explainer note (Gemini) | 12 |
| POST | `/api/chat` | Chat Assistant's Gemini path | 40 |
| POST | `/api/simchat` | Simulation helper (Gemini). No page calls it now | 40 |
| POST | `/api/brief` | A plain-language rotation brief from the farmer's answers and NASA climate (Gemini). No page calls it now | 8 |
| POST | `/api/translate` | Translator (Gemini) | 120 |
| POST | `/api/fieldconditions` | Weather and soil for a typed farm or imported fields | 10 |
| POST | `/api/liveconditions` | Field Conditions | 30 |
| POST | `/api/fieldhealth` | Field Health | 10 |
| GET | `/api/farmmap?lat=&lon=` | Draw a farm map for a spot | 20 |
| POST | `/api/farmmap/upload` | Draw a farm map from an uploaded photo | 20 |
| GET | `/api/farmmap/img/:name` | A drawn map image | none |

Request bodies are size-capped, secrets and server files are never served, and the 30-day and 44-season downloads are cached on disk (`os.tmpdir()`).

---

## Run It Locally

1. Install **Node.js 18 or newer** (no `npm install` needed; there are no packages).
2. Optional, for the AI helpers: copy `.env.example` to `.env` and set `GEMINI_API_KEY=` (get one at https://aistudio.google.com/apikey). Without a key everything else works.
3. Optional, for drawing new farm maps: Python 3 and `pip install -r farmmap/requirements.txt`.
4. Start it:

   ```bash
   npm start
   ```

5. Open http://localhost:8787 (or the `PORT` you set). Stop with Ctrl+C.

The simulator also opens as a plain file (`public/deepdive/index.html`) and works offline on the built-in county data. A farm anywhere else needs the server. **Never commit or upload `.env`.**

---

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `GEMINI_API_KEY` | none | Turns on the AI helpers. `GOOGLE_API_KEY`, `Gemini_Api` and `Gemini_key` are also accepted |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Model for the AI helpers |
| `GEMINI_CHAT_MODEL` | `GEMINI_MODEL` | Model for the chat |
| `PORT` | 8787 | Port for `node server.js` |
| `TRUST_PROXY` | unset | Number of proxies in front of the server, so per-visitor limits read `X-Forwarded-For` (1 for a single host proxy, 2 for Cloudflare in front of one). Leave unset when visitors connect directly. Not needed on Vercel, which provides `x-real-ip` |
| `FARMMAP_URL` | unset | On Vercel: the address of a full server that can draw farm maps; map requests are forwarded there |
| `FARMMAP_PYTHON` | `python3` | Python used for the farm map converter |

---

## Tests

| Command (in `simulator-source/`) | What it checks | Result |
|---|---|---|
| `node --test tests/*.test.js` | Both crop models, the crop library against the FAO-56 table, temperature limits, believable harvests, advice wording and `/api/cropdata` | 105 of 105 pass |
| `node verify/qa2/chat_test.js dist/simulator.test.html out.md` | 265 chat cases, including the 35 published in `verify/chat_rules.json`, and the "How This Answer Was Made" trace | 265 of 265 (100%) |
| `node verify/qa2/setup_test.js dist/simulator.test.html` | Questionnaire, example farm, saved answers, phone layout | all pass |
| `node verify/qa2/realmap_test.js dist/simulator.test.html outdir` | The farm map view | all pass |
| `node verify/qa2/livemap_test.js dist/simulator.test.html outdir` | The near-real-time warnings map | all pass |
| `python3 tools/validate.py` | Re-runs the leave-one-year-out yield check (about 2 minutes) | writes `data/validation.json` and the tables in VALIDATION.md |
| `python3 tools/validate_counties.py` | The 14-county check, transfer and refit (2 to 5 minutes) | writes `data/validation_counties.json` and `public/images/validation-counties.svg` |
| `node verify/qa2/world_test.js dist/simulator.test.html` | Farms in France, India, Kenya and Brazil with a faked server | all pass |
| `python3 tools/validate_global.py` | The worldwide check (needs the downloads in VALIDATION.md) | writes `data/validation_global.json` and `public/images/validation-global.svg` |
| `(cd raw && sha256sum -c HASHES.txt)` | Every raw NASA, USDA, NOAA and Open-Meteo download (the paths in the list start inside `raw/`) | matches |

The page tests use Playwright and run against `dist/simulator.test.html`. Build the simulator first:

```bash
cd simulator-source
python3 build.py   # writes dist/deep-dive.html; copy it to ../public/deepdive/index.html
```

---

## Deploying

**Vercel** (how the live site runs), set by `vercel.json`:

- `public/` is served as the website; the simulator, the 14 county farms and their maps run in the browser. `api/cropdata` reads the files in `simulator-source/data/global/`.
- `api/index.js` is the one Vercel function. A rewrite sends every `/api/...` request to it, and it passes the request to the same handler `node server.js` uses. One function keeps the site within the Hobby plan's limit of 12 functions per deployment; `maxDuration` is 60 seconds.
- `.vercelignore` leaves the Python tools, raw data and simulator sources out of the upload, but keeps `simulator-source/data/global/`.
- Settings: Framework Preset "Other", Root Directory the repository root, environment variable `GEMINI_API_KEY`.
- Drawing a **new** farm map needs Python, which a Vercel function does not have. Set `FARMMAP_URL` to a full server to forward those requests; without it, a new address or photo shows the nearest example county's map, or a simple drawing for a farm far from those counties.

**Any host with Node 18+**: `npm start`. Give it at least 1 GB of memory if the farm map converter is installed. Static pages are gzip-compressed and cached for 5 minutes. Health check: `GET /`.

**Docker**: `Dockerfile` (Node 20, Python 3 and the converter's packages) and `.dockerignore` (which leaves `.env` out). `deploy/huggingface/` holds a Dockerfile and Space README for a Hugging Face Docker Space (these need a Hugging Face PRO account as of November 2026). Neither has been built here; test before depending on them.

---

## Repository Layout

```
README.md, LICENSE, package.json      "npm start" runs server.js; no dependencies
server.js          the server: static files, every API route, Gemini helpers, rate limits
farmfit.js         farm fitting (NASA POWER, NRCS, NASS), 30-day outlook, address lookup
cropdata.js        crop calendar, yield, price and rotation records for a point
fieldgeo.js        field import: outlines, NASA POWER 44 seasons, GLO-30 terrain, soils, yields; COG reader
fieldlive.js       Field Conditions: all sources, deadlines, warnings
fieldsat.js        Sentinel-2 search (Earth Search STAC) and pixel reading, burn test, weak zones
fieldfire.js       NASA GIBS fire detections with a built-in PNG decoder
fieldhealth.js     Field Health: the season series, indices, scores, causes and advice
chatai.js          the Chat Assistant's Gemini path
farmmap.js         farm map service (runs farmmap/ or forwards to FARMMAP_URL)
farmmap/           the farm map converter (Python, OpenCV) with examples
api/index.js       the single Vercel function
vercel.json, .vercelignore, Dockerfile, .dockerignore, deploy/huggingface/
docs/evidence/     saved responses from the live checks (Iowa fields, Patiala burn check)
public/            the website
  index.html, styles.css, app.js     the four tabs
  sim-guide.js / .css                the guided tutorial
  images/                            screenshots, charts (validation-corn.svg, satellite-check.svg), logo
  deepdive/index.html                the simulator (one self-contained page, built from simulator-source/)
  deepdive/sample-fields.geojson, california-fields.geojson   sample field outlines
simulator-source/
  src/             engine.js and croplib.js (crop models), chat.js, analysis.js, questionnaire.js, controls.js, fieldview.js,
                   fieldimport.js, conditions.js, outlook.js, farmmap.js, i18n.js, sites.js (14 counties), app.js, CSS
  raw/             the raw NASA POWER, Open-Meteo, NRCS, NOAA and USDA downloads, SHA-256 in raw/HASHES.txt
  data/            NASS yields, validation results, the satellite check, global/ (crop calendars, yields, prices, tables)
  tools/           scripts that rebuild the data, the farm maps, the validation and the satellite check
  tests/, verify/  model tests, page tests and the published chat checks
  VALIDATION.md, DATA_NOTES.md, CONTRACT.md, QUESTIONNAIRE.md, REALMAP.md   how it was checked and where every number comes from
```

---

## Research And Testing

- [`docs/technical-report.md`](docs/technical-report.md): the model, data sources, assumptions, validation method, results and limitations in one report.
- [`docs/portfolio.md`](docs/portfolio.md): the architecture, the hardest engineering problems, what did not work, what we learned and the team's contributions.
- [`docs/farmer-testing/`](docs/farmer-testing/): our plan for testing EcoShift with farmers and extension specialists (no sessions have been run yet).

---

## Privacy: What Leaves The Browser

There is no account and no advertising. Answers and soil tests are saved in the browser. Past harvests typed under Your Own Yields are saved only in the browser and are not sent; if you use their average as a field's normal yield, the AI chat helper is not given harvest or money figures. On the live site, some information is sent out:

| What | Where it goes |
|---|---|
| Address you type | From the browser to Photon (OpenStreetMap). A street address also goes through the EcoShift server to the US Census geocoder |
| "Use my precise location" | Coordinates go from the browser to Photon, to get a place name |
| Farm location | The EcoShift server, which looks it up at NASA POWER, USDA, FCC, ISRIC SoilGrids, Open-Meteo, and USGS and EOX (farm map pictures), reads its crop calendar, yield and price files, and may ask Photon which country the spot is in |
| Land answers (drainage, tile, slope, soil test answer, limits, practices) | The EcoShift server, and Google Gemini for farm fitting when AI is on |
| Imported field outlines | The EcoShift server, which uses their positions to look up weather, elevation, soil, county, yields, fire, satellite images and land cover |
| Fields that were not imported, in Field Conditions | Stand-in squares around the soil points are sent the same way |
| Soil test values, last crop, assumed planting date, irrigation | The EcoShift server, with the field health check |
| Your own photo for the farm map | The EcoShift server, or the farm map server it forwards to. Where maps can be drawn, the picture is kept as a temporary file |
| Chat questions the built-in rules cannot answer | The EcoShift server and Google Gemini, with recent messages, farm name, place and coordinates, field details, settings, results and notes from your answers |
| Next 30 Days note | Warnings, harvest estimates and place name go to the server and Google Gemini |
| Translation | Screen text, which can include farm details and chat, and what you type in the chat, go to the server and Google Gemini |
| Page fonts | The browser loads them from Google Fonts |

The server also keeps temporary copies of public lookups and satellite readings.

---

## Credits And Licenses

- **NASA POWER**, NASA Langley Research Center (MERRA-2 from NASA GMAO; NASA SRB and CERES SYN1deg sunlight, none before 1984): daily weather and soil wetness. https://power.larc.nasa.gov/
- **NASA GIBS**, NASA EOSDIS: MODIS Terra NDVI and VIIRS / MODIS thermal anomalies.
- **Copernicus Sentinel-2** (contains modified Copernicus Sentinel data 2025-2026), read through Element 84 Earth Search on AWS; **Copernicus DEM GLO-30**; **ESA WorldCover 2021** (CC BY 4.0).
- **ECMWF**, **Copernicus ERA5 / ERA5-Land** and **CAMS** through **Open-Meteo** (CC BY 4.0).
- **USDA NRCS** Soil Data Access; **USDA NASS** Quick Stats; **USDA NAIP** via the USGS National Map (public domain).
- **Sentinel-2 cloudless 2020** by EOX IT Services (https://s2maps.eu, CC BY-NC-SA 4.0).
- **ISRIC SoilGrids** (CC BY 4.0); **Photon** and **OpenStreetMap** contributors (ODbL); **US Census** geocoder; **FCC** Area API.
- **GGCMI Phase 3 crop calendar** v1.01, Jägermeyr et al. 2021, CC BY 4.0, https://doi.org/10.5281/zenodo.5062513
- **GDHY** global dataset of historical yields, Iizumi and Sakai, v1.2 and v1.3 aligned, CC BY 4.0, https://doi.org/10.1594/PANGAEA.909132
- **FAOSTAT**, Food and Agriculture Organization of the United Nations, CC BY 4.0, https://www.fao.org/faostat/
- **FAO** Irrigation and Drainage Papers 56 and 33; the **AquaCrop** Reference Manual 7.3; the **FAO and IIASA** agro-ecological zones study of Kenya; **FAO** frost protection guide (Snyder and de Melo-Abreu 2005). FAO publications; we have not checked their reuse terms.
- **Zhao et al. 2022**, Nature Communications 13:4926 (CC BY 4.0), https://doi.org/10.1038/s41467-022-32464-0, and **Mudare et al. 2025**, Nature Communications 16:9552 (CC BY-NC-ND 4.0), https://doi.org/10.1038/s41467-025-64567-9: preceding-crop effects.
- Country codes from the Debian `iso-codes` package (LGPL-2.1-or-later).
- Iowa State University Extension crop budgets; USDA WASDE prices; USDA RMA volatility factors; Iowa cover crop cost-share.
- **Google Gemini** for the optional AI helpers.

Code: MIT License, see [`LICENSE`](LICENSE). The data keep their own licenses; some (EOX cloudless imagery, the free Open-Meteo service) are for non-commercial use.

Built by **Shaurya** and **Arnav** (Emerald High School) and **Ghrini** (Dougherty Valley High School) for the 2026 NASA Space Apps Challenge.
