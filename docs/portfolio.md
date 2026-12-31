# EcoShift Engineering Portfolio

How EcoShift is built, the hardest problems we solved, what did not work, what we learned and what we would research next. This is the project's story for reviewers. For the science, read [`technical-report.md`](technical-report.md). For the numbers, read [`simulator-source/VALIDATION.md`](../simulator-source/VALIDATION.md).

Live site: https://ecoshift-final-8dsi.vercel.app/
Challenge: 2026 NASA Space Apps, "Field Shift: Adapting Farms with NASA Data"
Team: Shaurya and Arnav (Emerald High School), Ghrini (Dougherty Valley High School)

## Contents

1. Architecture Overview
2. Data Ingestion
3. Geospatial Analysis And Satellite Integration
4. Crop Simulation
5. The Ten Helpers
6. AI Integration And Safeguards
7. Frontend And Backend
8. Automated Testing
9. Deployment And Reliability
10. The Hardest Engineering Problems We Solved
11. What Did Not Work
12. What We Learned
13. Next Research Questions
14. Team Contributions

---

## 1. Architecture Overview

EcoShift compares next season's crop choice against past weather for a farm anywhere. U.S. corn and soybeans use a model fitted on Iowa harvests; every other crop and country uses a library of 20 crops that follows water use only, which a worldwide check found mostly worse than following the yield trend (section 11).

One Node.js handler (`server.js`, no npm dependencies) serves the website and every API route. The same handler runs as `node server.js` on any host and as the single Vercel function `api/index.js`. The simulator and its crop model run entirely in the browser. The server fetches and caches public data, runs the field checks and talks to Google Gemini.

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

Rules that run through the whole design:

- **Deterministic numbers.** The harvest and money figures in the results are computed by the crop model. The AI can change some of its inputs within caps, and discusses numbers in its own words.
- **Degrade, do not fail.** With no AI key, no Python, or a slow outside service, the rest keeps working and the page says what is missing.
- **Tag every constant** as SOURCED, FITTED or DESIGN.
- **Pin raw data** with SHA-256 hashes in `simulator-source/raw/HASHES.txt`.

## 2. Data Ingestion

- **Built-in counties.** `simulator-source/tools/build_data.py` and `build_sites.py` (Python standard library only) turn raw downloads into the generated `climate.js` and `sites.js` for 14 counties. Rebuilding from the saved raw files reproduces `sites.js` exactly (checked 15 November 2026, `DATA_NOTES.md`). Every download has a URL and hash.
- **Imported fields.** `fieldgeo.js` takes GeoJSON or KML outlines, cleans the rings, finds the geodesic area and an interior point, then in parallel fetches 44 seasons of NASA POWER weather (one series for the farm, cached 30 days), Copernicus GLO-30 terrain, USDA NRCS soil and USDA NASS county yields. It builds a farm that the simulator runs exactly like a built-in county.
- **Fallbacks.** If NASA POWER does not answer, the server uses Copernicus ERA5 through Open-Meteo and says so on the page.
- **Farms anywhere.** For a typed point the server fetches NASA POWER weather and USDA or SoilGrids soil there. `cropdata.js` reads the GGCMI planting calendar, GDHY yields and FAOSTAT yields, prices and areas for the spot from files built by `simulator-source/tools/global/`. Nothing is borrowed from another place: a missing value is reported as missing.
- **Validation data.** `tools/validate_fetch_nass.py` pulls NASS yields and stores the query URL and a hash for each raw CSV. We checked values by hand against published figures (for example 2012 = 137 and 2011 = 172 bu/acre).
- **Caching.** The 30-day outlook and 44-season downloads are cached on disk (`os.tmpdir()`), so a cold import takes about 30 seconds and a warm one a few seconds.

## 3. Geospatial Analysis And Satellite Integration

- **Terrain from Copernicus DEM.** Slope, height and low spots are averaged over every 30 m cell inside each field outline, using Horn's 3 x 3 method (`fieldgeo.js`).
- **Sentinel-2 field health** (`fieldhealth.js`): the clearest image of each field in every 8-day window of the season (about 20 to 25 images), turned into NDVI, NDRE, NDMI, red-edge position, SAVI, LAI, cover and uniformity, then scores and advice. Reflectance follows processing baseline 04.00.
- **Burned ground** (`fieldsat.js`, `fieldfire.js`): the Normalized Burn Ratio compared between two images, with thresholds and a cloud and shadow mask, then checked against NASA fire detections.
- **Near-real-time conditions** (`fieldlive.js`): weather, air quality, soil moisture, NASA soil wetness, fire, burned ground, ponds, low spots and soil fertility on one screen, each with its freshness.
- **Farm map** (`farmmap/`, Python with OpenCV and scikit-image): finds the four fields from a USDA NAIP photo or Sentinel-2 cloudless image and draws an illustrated map.

## 4. Crop Simulation

`simulator-source/src/engine.js` replays one season through each field day by day: a FAO-56 two-layer soil-water balance, FAO-56 Penman-Monteith ET0, growing-degree-day stages, a planting rule, frost, rotation and cover-crop effects, and a yield formula where only the weather-stress part is compressed by a fitted exponent. Three weather exponents are fitted per crop by leave-one-year-out against USDA NASS Iowa yields. That is the U.S. corn and soybean model. `croplib.js` handles every other crop and country: the FAO-56 balance with each crop's coefficients, the FAO-33 yield response, published temperature limits for which crops to offer, and two published reviews for the effect of the crop before. Full detail in [`technical-report.md`](technical-report.md), sections 5 to 8b.

## 5. The Ten Helpers

EcoShift has ten parts, each with one job; the page hands results from one to the next. They are not agents that decide on their own. Six are plain code and four use Gemini. Code limits the settings the AI can change.

| # | Helper | Type |
|---|---|---|
| 1 | Questionnaire | Plain code |
| 2 | Farm-Fit Helper | Gemini |
| 3 | Crop Model | Plain code |
| 4 | Adviser | Plain code |
| 5 | Chat Assistant | Plain code, then Gemini |
| 6 | Field Importer | Plain code |
| 7 | Satellite Reader | Plain code |
| 8 | Outlook Explainer | Gemini |
| 9 | Translator | Gemini |
| 10 | Map Maker | Image processing (Python, OpenCV) |

The chat path shows the pattern. Plain rules first, Gemini only when the rules do not understand, then a code check, then the crop model, and finally a visible trace.

```mermaid
flowchart LR
  T[Farmer types a what-if] --> R{Chat Rules<br/>chat.js}
  R -- understood --> CM[Crop Model replays 44 seasons]
  R -- not understood --> GA[Gemini Adviser<br/>structured JSON, closed list of settings]
  GA --> CC{Code Check<br/>clamp or reject each change}
  CC --> CM
  CM --> AN[Analysis compares the plans]
  AN --> TR["How This Answer Was Made"]
```

## 6. AI Integration And Safeguards

- Gemini answers to a JSON schema and may only propose settings from a fixed list. The browser clamps out-of-range values and rejects anything else. The crop model computes every number.
- The Farm-Fit Helper can only make small, capped changes (soil water-holding -15% to +10%, normal harvest +/-10%).
- The prompts carry the validation facts and tell the AI to say no more than those. A prompt cannot guarantee what an AI writes.
- Under every answer, "How This Answer Was Made" lists which helpers ran, so the farmer can see what was code and what was AI.
- Per-visitor rate limits on every AI route and a shared total of 600 calls per 10 minutes.
- With no key, the rule chat, the model and all non-AI features work the same.
- 265 chat cases pass, including the 35 published in `verify/chat_rules.json`.

## 7. Frontend And Backend

- **Frontend.** `public/` holds the four-tab site (Home, Project Details, Simulation, About Us). The simulator is one self-contained HTML file built from `simulator-source/src/` by `build.py`, so it can also open from a file and works offline on the built-in counties. It has a guided 11-step tutorial with large text, keyboard controls, screen-reader support and an optional voice, a questionnaire, a phone layout, metric units and translation into the farmer's language.
- **Backend.** `server.js` (about 720 lines) handles static files, every API route, rate limits, body-size caps and Gemini calls. `farmfit.js`, `fieldgeo.js`, `fieldlive.js`, `fieldsat.js`, `fieldfire.js`, `fieldhealth.js`, `chatai.js` and `farmmap.js` hold the data work. No npm dependencies: only Node 18 or newer.
- **Routes.** 16 API routes listed in the README's API Reference.

## 8. Automated Testing

| Command (in `simulator-source/`) | What it checks | Result in README |
|---|---|---|
| `node --test tests/*.test.js` | Both crop models, the crop library against the FAO-56 table, temperature limits, believable harvests and the crop data route | 105 of 105 pass |
| `node verify/qa2/chat_test.js dist/simulator.test.html out.md` | 265 chat cases and the "How This Answer Was Made" trace | 265 of 265 |
| `node verify/qa2/setup_test.js dist/simulator.test.html` | Questionnaire, example farm, saved answers, phone layout | all pass |
| `node verify/qa2/realmap_test.js` and `livemap_test.js` | The farm map view and the near-real-time warnings map | all pass |
| `node verify/qa2/world_test.js dist/simulator.test.html` | Farms in France, India, Kenya and Brazil with a faked server | all pass |
| `python3 tools/validate.py` | Re-runs the leave-one-year-out yield check (about 2 minutes) | writes `data/validation.json` |
| `python3 tools/validate_global.py` | Re-runs the worldwide check | writes `data/validation_global.json` |
| `(cd raw && sha256sum -c HASHES.txt)` | Every raw download | matches |

Beyond tests, the live checks are saved as evidence (`docs/evidence/`): the Iowa field health response and the Patiala burn check, each from 16 November 2026.

## 9. Deployment And Reliability

- **Vercel** serves `public/` as the site and one function, `api/index.js`, for every API route, with `maxDuration` 60 seconds.
- **Any Node 18+ host** runs `npm start`. A Dockerfile and a Hugging Face Space folder are included but have not been built here, so we say that in the README.
- **Time limits.** Every outside data source has a 40-second deadline, and the NASA fire and soil checks a 12-second budget (6 seconds more for burn confirmation). A late source is shown as "did not answer in time" and the rest still shows.
- **Graceful fallbacks** for NASA POWER (to ERA5), Gemini (rule chat), Python (nearest example county map).
- **Security basics.** Request bodies are size-capped, secrets and server files are never served, per-visitor rate limits, `.env` is never committed.

---

## 10. The Hardest Engineering Problems We Solved

### 10.1 One Vercel function for every API path

The Hobby plan allows 12 functions per deployment, and EcoShift has 15 routes. We could not use one file per route. We moved to a single function, `api/index.js` (commit `e155ed8`), and a rewrite in `vercel.json` that sends every `/api/...` request to it, where it calls the same `handle` function that `node server.js` uses.
It then took two more fixes. Vercel adds its own query (`?__p=<path>&path=<path>`) to a rewritten request, which made some routes not match. We first added a temporary request echo to see exactly what arrived (`3ac7a22`), then cleaned the query so the handler sees the exact address the browser asked for (`25f0561`). The outcome is one function, the same code locally and on Vercel, and no route-specific logic in the deployment config.

### 10.2 Reading only the needed bytes of Sentinel-2 and Copernicus DEM

Sentinel-2 scenes and DEM tiles are big files. A field covers a few pixels. Both are Cloud Optimized GeoTIFFs on public AWS buckets, so `fieldgeo.js` and `fieldsat.js` read the header, work out which internal tiles overlap the field, and fetch only those byte ranges with HTTP `Range` requests (`fieldgeo.js` reads the first 64 KB, then each needed tile by offset and length). This keeps a field check to a few seconds of download instead of whole scenes, and it needs no GDAL or other library. We average terrain over every 30 m cell inside each outline rather than sampling one point.

### 10.3 Decoding NASA GIBS fire PNGs without libraries

NASA GIBS serves fire detections as map images, not point records. `fieldfire.js` fetches a small PNG over each field (plus about 400 m) and decodes it itself using Node's built-in `zlib`: it concatenates the IDAT chunks, inflates them, undoes all five scanline filters, and handles RGB, RGBA, grey and palette images with transparency. A pixel that is not transparent is a detection. A library would have broken our no-dependencies rule, and the whole file, decoder included, is about 117 lines. The README says plainly that these are map pixels, not FIRMS point records.

### 10.4 A 40-second deadline per data source

A live conditions request touches about ten outside services, and any one can hang. Vercel stops a function after its limit, and a half-finished answer is worse than none. Every source in `fieldlive.js` has a 40-second deadline, the NASA fire and soil checks share a 12-second budget (plus 6 seconds for burn confirmation), and each fetch is cancelled with `AbortSignal.timeout`. A source that is late is listed as "did not answer in time" and the rest of the screen still shows. The commit that added the deadline is `bc5ac07` ("live conditions answer within 40 s so Vercel never times out").

### 10.5 Keeping AI in check on the numbers

A chat that can say anything can also say wrong numbers. We split the system so the crop model computes the results. Gemini returns JSON that must fit a schema, chooses only from a fixed list of settings, and the browser clamps or rejects what it returns. The crop model then computes the result. The prompts also carry the real validation numbers, though a prompt cannot guarantee what an AI writes. Under each answer, a trace shows which helpers ran. Checked by 265 chat cases.

### 10.6 Leave-one-year-out validation

With 44 seasons, fitting and testing on the same years gives flattering numbers. We built `tools/validate.py` to refit the three weather exponents and choose the structural settings inside each of 44 folds, predict the held-out season, and compare against a trend-only guess, ridge regression and gradient boosting. The result was uncomfortable (see 11.1), but the method made the audit possible, and the whole check re-runs in about 2 minutes.

### 10.7 Checking our weather data against stations

An audit suspected NASA POWER's cold fall nights, and a first fix that matched POWER to ERA5 cut corn r from 0.48 to 0.19. We went to three NOAA GHCN-Daily stations near Ames (through a public AWS copy, since two NOAA web services were blocked in our build environment). They showed POWER within -0.1 to +1.2 C of the stations and ERA5 running 1.4 to 2.6 C warm. We reverted the change because the station data said so, not because of the score.

---

## 11. What Did Not Work

These come from `VALIDATION.md` (audit rounds) and the git history.

### 11.0 The worldwide check

We expected the crop library to carry some skill everywhere. Scored against GDHY yields at 301 places, it was mostly further from the record than the yield trend (median skill -0.13; 24% of 375 cell and crop pairs above zero). It does carry some signal about which years were bad (median r 0.21). The model sees only water, was run without irrigation, and uses one planting date for all years. We publish the result, show it near the farm in the app, and describe the tool outside the U.S. Corn Belt as a way to compare plans, not to predict a harvest.

The same work showed that our first temperature limits told farmers that crops would not ripen where yield records show them grown for decades. We widened the limits near recorded places and labelled them as our own.

### 11.1 The original headline was too strong

At first the model was calibrated on one year (gamma set so 2012 corn gave 77%). Scored against NASS it reached corn r 0.36 and no real skill over trend. After we moved to leave-one-year-out, the round 3 audit reproduced our numbers and found the headline stronger than the evidence. The final result: corn r 0.48 and RMSE 9.9 against 11.3 for trend-only over 44 seasons, but no skill outside 1988 and 2012 (RMSE 9.9 against 9.7, r 0.27). We rewrote the headline, the README and the site wording to say this. Later, the site and README wording was made positive again and kept in step with the evidence (commits `f420a66`, `2ba90bd`).

### 11.2 One fitted exponent shrank the real management effects

Applying gamma to every multiplier made corn after corn cost 0.5 points instead of about 8.5%. Gamma now applies only to the weather-stress part, and planting date, frost, rotation and cover-crop effects are applied afterwards.

### 11.3 Record-yield years ranked as disasters

2017 and 2021 ranked 4th and 3rd worst. The model's roots found subsoil as dry as the root zone above, and it had no water-table supply. We added a two-layer 1.5 m profile and an FAO-56 capillary rise term. They now rank 10th and 9th lowest, though the likely rest of the miss is the difference in rain between POWER and ERA5, which we cannot fix here.

### 11.4 Heat damage could not be fitted

The fitted corn heat slope is 0. Heat is not identifiable from this yield record, so the temperature slider uses a published-average floor, and we say it is an assumption.

### 11.5 Gradient boosting and "more AI" did worse

Gradient boosting scored r 0.20 and RMSE 11.9 for corn, worse than trend-only. With 43 training seasons the trees overfit. Ridge regression did beat our process model, but cannot compare rotations, so we kept the process model and recorded the deviation from our own pre-registered rule.

### 11.6 Matching POWER to ERA5 on frost

This reduced corn r to 0.19 and was reverted after station data contradicted it (see 10.7).

### 11.7 "Typical year" was a cool year

The old typical year (1984) was the fourth coolest of 44 seasons, so a 1 C cooler season meant a hard frost at the dough stage. Typical year is now the season closest to the median in both June to August rain and May to September warmth: 2011.

### 11.8 The Vercel routing

Two false starts before the single-function rewrite worked (see 10.1).

### 11.9 Things we could not do

- NOAA and Iowa Environmental Mesonet web services were blocked in our build environment.
- The Open-Meteo free tier returned HTTP 429 for six counties in the first build, so they borrowed Story County's heat thresholds. A later run filled in five of them. Christian County, Kentucky still reuses Story County's.
- CropScape failed TLS in our environment, so the MODIS check uses a hand-built cropland mask, and we did not disable TLS.
- Drawing a new farm map needs Python, which Vercel does not provide.
- We have not yet tested the tool with farmers.

## 12. What We Learned

- A validation that disappoints is more useful than a number we like. Reporting "no skill outside the two droughts" made the tool's claims smaller and more honest, and made every later claim believable.
- Check data against independent measurements. The station comparison changed a decision that the model score alone would have pushed the other way.
- A simple statistical model can beat a careful process model on a prediction test and still be the wrong tool, because it cannot answer the question the user asks.
- Tag every constant by where it came from. When a reviewer asks "where does this number come from?", the answer is in the code.
- Limits of the host shape the design: the 12-function limit, request timeouts and memory all decided what we built.
- Fewer dependencies means more work (a PNG decoder, a COG reader) but also fewer ways to break, and everything runs anywhere with Node.
- Honest wording is a feature. We changed wording on the site many times to match what the evidence supports.
- Real users are still missing. We built a testing plan (`docs/farmer-testing/`) because we do not know yet whether it helps decisions.

## 13. Next Research Questions

1. Does adding irrigation, heat or a local fit give the crop library skill over the trend in places where it has none today?
2. If we replace the model's weather response with a regression and keep the process model for management effects, does the combined tool beat both?
3. How does the ranking of rotations change under projected, downscaled future weather, compared with replaying 1982 to 2025?
4. Can field trial or long-term experiment data validate the cover-crop and rotation effects that now come from budgets and trials?
5. Can Sentinel-2 field health predict measured yield on real fields, and how large is the error?
6. How often does the burned-ground check give false positives across regions and seasons?
7. How should drought-year price changes and crop insurance enter the money results?
8. Does seeing the 44-season spread change what farmers decide, and what do they need to see before they act? (Answered only by the farmer tests.)
9. Can tile drainage be added, and does it change the ranking on poorly drained soils?

---

## 14. Team Contributions

This section is a template. Each member fills in their own part. We have not guessed who did what.

### Shaurya

[describe what you built]

### Arnav

[describe what you built]

### Ghrini

[describe what you built]
