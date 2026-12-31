# EcoShift Simulator (With The Farm Questionnaire)

NASA Space Apps 2026, "Field Shift: Adapting Farms with NASA Data".

**To use it:** open the site's Simulation tab, or the built page `public/deepdive/index.html`. No install, no account and no API key. Opened as a file it works offline on the 14 built-in U.S. counties (the web font needs internet; a system font is used otherwise). A farm anywhere else needs the server, which fetches its weather, soil and crop records.

**To run the live features:** from the repository root run `node server.js` (with `GEMINI_API_KEY` in `.env` for the AI helpers) and open http://localhost:8787/deepdive/.

## What It Does
1. **Farm questionnaire.** Short questions, all skippable: where the farm is (address search or your location, anywhere), your fields and crops, own or rent, water, land, limits, crops you will not grow, contracts, budget and cost-share, priorities, buyers. "Use the example farm" loads Story County, Iowa.
2. **Simulation.** Replays past seasons (1982 to 2025) of NASA POWER daily weather on your fields and compares next season's crop choices.
   - **U.S. corn and soybean fields** use a model fitted on Iowa harvests, with USDA soils and county or Iowa State normal yields.
   - **Every other field** (outside the U.S., or another crop) uses a library of 20 crops modelled from water use only (FAO-56 and FAO-33), with GGCMI planting calendars, GDHY or FAOSTAT normal yields and FAOSTAT prices. See `DATA_NOTES.md`, "Global Method".
   - **Money.** Dollar totals, costs and insurance are for Iowa counties. Other U.S. farms see differences between plans. Outside the U.S., revenue is in local currency from FAOSTAT national prices or your own, and profit only when you enter costs.
3. **Your farm's own data** (server). Weather and soil for your point (USDA NRCS soil survey in the U.S., ISRIC SoilGrids elsewhere). A U.S. farm inside one of the 14 built-in counties starts from the county data, shifted to the farm's own climate. With a Gemini key, your land answers make small, capped changes. The chat lists what was used and what was missing.
4. **Next 30 days** (server). Open-Meteo's forecast for your farm, a rough estimate for days 17 to 30, and fixed-rule warnings.
5. **Farm map** (server). An illustrated map drawn from a USDA NAIP aerial photo (U.S.) or EOX Sentinel-2 cloudless (CC BY-NC-SA 4.0). It needs Python on the server (`pip install -r farmmap/requirements.txt`). The map is a drawing, not a survey.
6. **Advice.** Option cards with why, evidence, extra work and gaps, a strip of past seasons, a printable plan, and your own past yields beside the model's.

## How Far To Trust It
Use it to compare plans under past weather, not to predict a harvest.

- The U.S. corn and soybean model catches the 1988 and 2012 Iowa droughts but is no better than the yield trend in ordinary years. The 14 county checks show a small gain over the trend, often within the noise.
- The crop library was checked worldwide against GDHY yields for maize, wheat, rice and soybeans: median skill -0.13, above zero in 24% of 375 cell and crop pairs. Other crops are not checked at all.
- No farm's own harvests are used, and it has not been tested with farmers.

Details: `VALIDATION.md` and `DATA_NOTES.md`.

## Inside This Folder
- `src/`: the code. `engine.js` and `croplib.js` are the crop models; `questionnaire.js`, `chat.js`, `analysis.js`, `controls.js`, `fieldview.js`, `outlook.js` and `app.js` are the page; `sites.js` holds the 14 counties.
- `data/`, `raw/`: downloaded and derived data with SHA-256 hashes (global files are listed in `DATA_NOTES.md`).
- `tools/`: scripts that rebuild the data and re-run the checks.
- `tests/`, `verify/qa2/`: tests.
- The server side is in the repository root (`server.js`, `farmfit.js`, `fieldgeo.js`, `cropdata.js` and others).

## Rebuild And Test
```
cd simulator-source
python3 build.py                  # writes dist/deep-dive.html; copy it to ../public/deepdive/index.html
node --test tests/*.test.js       # model and data tests
python3 tools/validate.py         # re-runs the Iowa yield check (about 2 minutes)
```
The page tests in `verify/qa2/` need Node with Playwright and run against `dist/simulator.test.html`.
