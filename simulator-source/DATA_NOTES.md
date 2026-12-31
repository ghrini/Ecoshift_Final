# Data notes

Everything down to "Global Data" (the U.S. data) is rebuilt with `python3 tools/build_data.py` (standard library only) from the files in `raw/`. Hashes are in `raw/HASHES.txt`. All pulls were made on 2026-11-14.

## What was pulled

| File | Request | sha256 |
|---|---|---|
| raw/power.json | `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=T2M_MAX,T2M_MIN,T2M,T2MDEW,RH2M,WS2M,ALLSKY_SFC_SW_DWN,PRECTOTCORR,PS,GWETROOT&community=AG&longitude=-93.47&latitude=42.03&start=19810101&end=20251231&format=JSON` (POWER Daily API v2.10.3, sources MERRA2/SRB/SYN1DEG, LST) | 9786283ff5c72195402ab85f149646a015a1858a296868c450b6a10345f85bc9 |
| raw/openmeteo.json | `https://archive-api.open-meteo.com/v1/archive?latitude=42.03&longitude=-93.47&start_date=1981-01-01&end_date=2025-12-31&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration&timezone=America/Chicago` (grid cell snapped to 42.0035, -93.4061, 293 m) | 85aba3a89717175ac4bdfc7d2f1643a75fd4ff85392e51d505777d8374323f3d |
| raw/nrcs_sda.json | POST `https://sdmdataaccess.sc.egov.usda.gov/Tabular/post.rest`, one SQL: `SDA_Get_Mukey_from_intersection_with_WktWgs84` for four points joined to `mapunit` and `muaggatt`. All four points returned a map unit (no fallback point was needed). | c5daf255eb1b8a447cab25fd7aab0511fbc8dfc3a3e1ee305ed3d04ca412be11 |

## Where each number comes from

**src/climate.js** (generated; do not hand-edit)
- 44 season years, 1982-2025. Season Y = 16 Nov (Y-1) to 15 Nov Y, 29 Feb dropped, 365 days. Arrays are integers scaled as in `meta.scale`.
- tmax, tmin, rain (PRECTOTCORR), gwr (GWETROOT), rad (ALLSKY_SFC_SW_DWN, MJ/m2/day, -1 where missing; POWER has no radiation before 1984-01-01, so 776 days of seasons 1982-1984 are -1) come straight from POWER.
- et0: FAO-56 Penman-Monteith computed from POWER (Tmax, Tmin, T2MDEW for vapour pressure, WS2M, radiation, elevation 310.22 m, latitude 42.03). Hargreaves is used on days without radiation. No soil heat flux term (daily step).
- meta.typicalYear (1984, kept in the generated file but no longer used): the season whose June-August rain alone is closest to the median of the 44 seasons (322.3 mm). The app's typical year is set in `src/data.js` (`weatherScenarios`, id `typical`, label 'Typical year (2011)'): 2011, the season closest to the median in both June-August rain (POWER 293 mm against a 322 mm median) and May-September growing degree-days, seasons 1982-83 skipped (`tools/validate.py` scenario checks). Its note no longer calls 293 mm the median.
- meta.heatMatch: the POWER Tmax thresholds exceeded on as many June-August days (1981-2025) as ERA5 (Open-Meteo) exceeds 29, 30 and 35 C. Searched on a 0.1 C grid; c29 came out 30.0 here (the plan's earlier hand analysis said 29.9; within one grid step).
- meta.et0Check: June-August ET0 totals, ours vs Open-Meteo.

**src/data.js**
- `farm.fields[].soil`: NRCS Soil Data Access map unit at one point per field (name, aws0150wta, drclassdcd, hydgrpdcd, slopegraddcp). `awcMmPerM = aws0150wta * 10 / 1.5`, rounded. The points are stand-ins for real field centres; the field polygons in this file are illustrative.
- `farm.countyAwcMmPerM`: 180, a reference value rounded from the soils above; not computed from a county-wide query.
- `weatherScenarios[].year`: typical = meta.typicalYear; 2012, 2019, 2023 as named; lateFreeze = season with the latest spring frost (Tmin <= 0 C, 1 Mar to 30 Jun), 1997 (15 May); earlyFrost = season with the earliest fall frost (Tmin <= 0 C, 1 Jul to 30 Dec), 1991 (19 Sep). Both confirm the earlier analysis.
- `economics`: corn $4.60 and soybean $12.10 per bushel (Nov 2026 WASDE, 2026/27 season-average, via DTN); corn cost $911.98, corn after corn $960.02, 211 bu/acre (ISU A1-20, Jan 2026, read from the PDF 2026-11-26); soybean $679.11 at 61 bu/acre (same PDF); N 146 lb/acre after soybean (ISU MRTN 2022), $0.57 per lb N (anhydrous $938/ton, DTN Nov 2026); volatility corn 0.15, soybean 0.13 (RMA 2026 via farmdoc daily); rye cost-share $30/acre (IDALS 2026). The N figure for corn after corn (190 lb) is a working number, not checked against a source.
- `sources`: links for POWER, Open-Meteo, NRCS, ISU, WASDE, RMA, IDALS, FAO-56, FAO-33 (plus the earlier entries).

## Known limits

- POWER is a MERRA-2 based grid of about 0.5 x 0.625 degrees (roughly 50 km). All four fields fall in one cell and share one weather series. Field differences come from soil, slope and crop history only.
- POWER runs warm in hot summers. Daily Tmax tracks ERA5 closely (correlation about 0.99) but June-August is warmer, and 2012 and 2023 are much hotter in POWER. `heatMatch` removes the average gap, not the extra extremity of hot years. Quote heat-day counts as a range from both datasets. No station data were checked, so which is closer to truth is unknown.
- Our ET0 is within about 11% of Open-Meteo's ERA5 ET0 for the three check summers (2012 +10.3%, 2019 -11.3%, 2023 +3.9%), but the sign changes by year, so it is not a uniform bias.
- GWETROOT is MERRA-2 modelled root-zone soil wetness. It is not SMAP and must not be labelled as SMAP.
- Radiation is missing before 1984 in POWER; ET0 for those days is Hargreaves.
- Costs are Iowa State 2026 budgets (A1-20), read from the PDF itself on 2026-11-26.
- Oats cost ($420), oats price ($3.50), oats yield (80 bu/acre) and the rye seeding cost ($37) are placeholders with no source. Hide oats from ranked recommendations until sourced.
- Prices are held constant across replayed years. Drought years in reality tend to raise prices (2012 prices rose sharply), so fixed prices overstate drought losses; the why text for the 1988 and 2012 scenarios says so.
- Open-Meteo free tier is non-commercial, CC BY 4.0 (attribution required).
- Soil comes from the map unit at a single point; real field outlines may cross other map units.
- `FS.data.sample` is `false` and `FS.engine.sample` is `false`: the weather and soils are real; the farm layout, field outlines and acres are illustrative (said in the data.js header).
- Frost: POWER nights are colder than ERA5 in Sep-Nov, so we checked both against three NOAA GHCN-Daily stations around Ames (USC00130200 AMES 8 WSW, USW00094989 AMES MUNI AP, USC00131710 COLO; downloaded from https://noaa-ghcn-pds.s3.amazonaws.com/csv/by_station/<ID>.csv into `raw/ghcn/`, sha256 in `raw/HASHES.txt`). POWER's Sep-Nov Tmin is within -0.1 to +1.2 C of the stations; ERA5 is 1.4-2.6 C warm. Median first -2 C night: stations 17-21 Oct, POWER 23-26 Oct, ERA5 28-31 Oct. The engine therefore keeps the agronomic killing-frost threshold, Tmin <= -2 C on POWER, for spring and fall (`KILL_FALL_C`, `KILL_SPRING_C`). `tools/frost_compare.py` regenerates `data/frost_compare.json`. (The Iowa Environmental Mesonet and NOAA NCEI web services were blocked in the build environment; the AWS copy of GHCN-Daily was not.)
- Heat is not identifiable from the NASS yields (fitted heat slope 0); the temperature slider uses a published-average floor on warming losses (Zhao et al. 2017, corn 7.4%, soybean 3.1% per degree C; `WARM_LOSS` in `src/engine.js`). Cooling is the model only.
- Soil drainage differences between fields come from the NRCS drainage class through design constants (`WT_SHARE`, `DRAIN_K`), not from measured data; tile drainage, common on these soils in Story County, is not modelled.
- The 'cover' metric is months with living roots in the field (crop alive from emergence/seeding to termination, maturity or killing frost), not green ground cover. API field names (`greenCoverMonths`, `greenCoverMonthsAdded`) are unchanged.
- Risk numbers (worst 5 seasons, risk label and ranking, bad-year half of the balanced score) widen each season's yield deviation to the observed Iowa spread (k 1.57 corn, 2.20 soybean, from `data/validation.json`). `worst5PerAcre` = the plan's own worst-5 average minus the current plan's.
- Cost-share is one-time: full in 'this season', once in the 44-season average.

## Planting shift and weather events (API_V3 sections 1 and 2)
- `controls.crops.plantShiftDays` (-21..+21, default 0): moves every cash crop's target planting and harvest dates, and the end of a cover crop killed for it, by that many days (`planShifted` in `src/engine.js`). The existing rules do the rest: the wet and cold soil planting rule, growing-degree-day stages, frost checks, and the sourced planting-date curves (corn: ISU 1997-2000 trials; soybean and oats: design values already in the model). The hybrid stays the one matched to the usual dates. No new fitted numbers. At 0 the results are identical to before.
- `controls.weather.events` (up to 3, default []): `dryspell` multiplies that calendar month's rain by 0.3 (moderate) or 0 (severe); `wetspell` by 2 or 3; `heatwave` adds 5 or 8 C to Tmax and 2 or 3 C to Tmin on days 10 to 19 of the month. The multipliers and temperature steps are design values from API_V3. A heat wave raises ET0 the way the temperature slider does (ET0 x (1 + 0.03 x the mean temperature rise)). There is no heat-damage penalty (heat is not identifiable from the NASS yields), so the result is mostly extra water use. At [] the results are identical to before.
- `FS.engine.seasons(fieldId, controls)`: yield % and $/acre of the current plan and the chosen plan in all 44 seasons under the same controls, from the cached yield table. Money is null where it is hidden (oats).


## Locations (API_V4 section 1, `src/sites.js`)
Built by `python3 tools/build_sites.py` (standard library only; reuses the functions in `tools/build_data.py`; raw downloads cached in `raw/sites/<id>/`, sha256 in `raw/HASHES.txt`). Pulled 2026-11-15. `src/sites.js` (about 2.2 MB) is generated; do not hand-edit.
- **story-ia** is the existing data: `climate: null` (the page's `FS.data.climate`), soils copied from `src/data.js`, normal yields 211 / 61 (ISU budget), `validated: true` (Story County yields were checked against NASS).
- **13 other counties** (`validated: false`): O'Brien IA (43.09 N, 95.63 W), Champaign IL (40.10, 88.20), Tippecanoe IN (40.36, 86.88), Blue Earth MN (44.06, 94.05), Saunders NE (41.22, 96.65), Brookings SD (44.35, 96.85), Wood OH (41.35, 83.68), Cass ND (46.90, 97.25), Dane WI (43.17, 89.20), Lenawee MI (41.85, 84.10), Saline MO (39.12, 93.20), Nemaha KS (39.82, 96.05), Christian KY (36.80, 87.55). Each point is a farmland location near the county centre, chosen by hand from general knowledge of the county (not from a map layer); the points were not checked against land cover.
- **Weather**: NASA POWER daily 1981-2025, same parameters and community (AG) as Story, one grid cell per point (about 50 km). Seasons 1982-2025 built with the same code as Story (16 Nov to 15 Nov, 29 Feb dropped, same scales and rounding, FAO-56 Penman-Monteith ET0 with the site's latitude and POWER elevation). `meta.typicalYear` is the median-June-August-rain season as in `build_data.py`; the engine recomputes the typical year its own way. Radiation is missing before 1984 for every site (about 776-779 season days = -1, Hargreaves ET0 there).
- **Open-Meteo ERA5 / heatMatch**: every county has its own ERA5 series and its own `heatMatch` except Christian County, Kentucky, which reuses Story County's (30.0 / 31.0 / 38.2) and has `et0Check: null`; `meta.heatMatchFrom` says which (an earlier build had six counties reusing Story's after the Open-Meteo free tier returned HTTP 429; a later run filled them in). Christian County's heat thresholds therefore carry Story's POWER-versus-ERA5 gap.
- **Soils**: NRCS Soil Data Access (`SDA_Get_Mukey_from_intersection_with_WktWgs84` joined to `mapunit` and `muaggatt`), four points at the same offsets from the county point as Story's four fields (1-3 km apart). Same fields as the data.js soil objects (`awcMmPerM = aws0150wta * 10 / 1.5`). Every point returned a map unit on the first try. Champaign's four points all fall in one map unit, so its four fields have the same soil.
- **Yields** (`normalYield`, and `normalYieldDetail` with the yearly values): USDA NASS Quick Stats county survey yield (CORN, GRAIN and SOYBEANS, bu/acre, all production practices, so irrigated acres are included where a county has them, notably Saunders NE), mean of 2020-2024; the yearly values are in `normalYieldDetail` and the raw CSV in `raw/sites/<id>/nass_*.csv`. Years NASS did not publish for the county were left out: Champaign IL corn and soybean 2020-2023 (no 2024), Saunders NE corn 2020, 2022, 2023, Wood OH soybean 2021-2024.
- Not real or not site-specific: prices (national), costs (Iowa State budgets), the field layout and acres, and the heatMatch of six sites (Story's).

### Raw downloads for the 14 counties

`raw/sites/<id>/` holds every county's downloads (NASA POWER daily, NRCS soil queries, NASS county yields and, where it was fetched, Open-Meteo ERA5), with SHA-256 hashes in `raw/HASHES.txt` (run `sha256sum -c HASHES.txt` from inside `raw/`). Re-running `python3 tools/build_sites.py` on these files reproduces `src/sites.js` exactly (checked 15 Nov 2026), with one exception: for Christian County, Kentucky the ERA5 series was not fetched for the shipped build, so its heat thresholds reuse Story County's (`meta.heatMatchFrom` says so). That file is left out on purpose; if a rebuild manages to fetch it, only Christian County's heat thresholds change.

## Satellite check (MODIS NDVI)

- **Source:** NASA GIBS WMS, layer `MODIS_Terra_L3_NDVI_16Day` (MODIS Terra 16-day NDVI composites, 250 m): `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=MODIS_Terra_L3_NDVI_16Day&CRS=EPSG:4326&BBOX=41.86,-93.70,42.21,-93.23&WIDTH=209&HEIGHT=156&FORMAT=image/png&TRANSPARENT=TRUE&TIME=YYYY-MM-DD`. No login. Pulled 2026-11-15.
- **Dates:** 345 composites, 2000-2025, every 16-day composite (grid from 1 Jan of each year) from April to October (13-14 a year). Files in `raw/gibs/`, one sha256 per file in `raw/HASHES.txt`. The date is the start of the 16-day period.
- **Decoding:** GIBS returns a colourised PNG. Each opaque pixel colour was matched to the layer's colormap (`https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_L3_NDVI.xml`, saved in `raw/gibs/`) and given the centre of its 0.005 NDVI bin. All pixels matched exactly. Sanity: mid-July Iowa cropland is 0.8-0.9 (2005: 0.89; 2012: 0.85; 2013: 0.74 on 12 July after a late spring).
- **Cropland mask:** CropScape (nassgeodata.gmu.edu) fails TLS here and TLS was not disabled, so no land-cover map was used. Mask = pixels whose median-year July-August NDVI is at least 0.70 and whose median-year 16 Apr-20 May NDVI is at most 0.50 (green in summer, still bare in spring). It keeps 84% of the box and so includes some grass and woodland. Chosen once, not tuned per year.
- **Limits:** 250 m pixels (county-wide mean, not the example farm's fields); colour-decoding precision 0.005; no cloud or quality masking of our own (composites are NASA's; no no-data pixels were seen in July-August); NDVI saturates in dense canopy; the 16-day date resolution limits the "peak date". Model values come from `tools/satellite_model.js` (engine unchanged). SMAP soil moisture was not used.

## Money and risk (`FS.engine.finance`, `src/finui.js`)
- **Itemised costs (`economics.costParts`)**: read from the Iowa State University Ag Decision Maker A1-20 "Estimated Costs of Crop Production in Iowa, 2026" (FM 1712, revised January 2026), https://www.extension.iastate.edu/agdm/crops/pdf/a1-20.pdf, downloaded 2026-11-26 and read from the PDF itself (this replaces the earlier secondary summaries). Pages 2, 3 and 5 (corn after corn at 193 bu, corn after soybean at 211 bu, herbicide-tolerant soybean at 61 bu), fixed plus variable summed per line: seed; fertilizer = nitrogen + phosphate + potash + lime; machinery = preharvest + harvest machinery (fuel, repairs, depreciation, drying); labor (2.80 / 2.55 / 2.20 hours at $20.40); crop insurance (80% revenue protection, $17.10 / $17.10 / $9.10); land = cash rent equivalent $274 (ISU's projection from the Iowa Cash Rental Rates Survey); other = herbicide, insecticide, miscellaneous and interest. Each set adds up to the PDF's "Total cost per acre" ($960.02, $911.98, $679.11); `tests/engine.test.js` checks this. Soybean total changed from the earlier $680 to $679.11.
- **Land rent and labor** are the user's own inputs (Crop Insurance / Costs And Profit sections of Results; `controls.other.fin`), defaulting to the ISU figures above ($274 an acre, $20.40 an hour). Cover crop seed and seeding ($37) is still an example value with no source, labelled so and editable.
- **Cost-share** ($30 an acre, 160-acre cap, Iowa only) is unchanged (IDALS) and is counted only when the Cost-share box is ticked.
- **Insurance** is a simplified revenue-protection approximation: guarantee = coverage (70/75/80/85%) x normal yield (ISU budget yield) x projected price (the model's price); payout = guarantee minus simulated revenue when positive. It ignores the harvest-price option, individual yield history (APH), units, deductibles and subsidy structure. The premium at 80% is the ISU budget line; premiums at 70, 75 and 85% are EXAMPLE VALUES (35%, 60% and 180% of the 80% premium), not RMA rates. Premium is editable.
- **Price band**: net return at the price one RMA volatility step below and above (corn 15%, soybean 13%; RMA 2026 factors via farmdoc daily). Yield and price are treated as independent.
- **Spread**: worst, median and best of the 44 replayed seasons, and the number of seasons with net return below zero after all costs (including land rent and labor). The "stress test" widens each season's weather deviation to the observed Iowa spread (`RISK_K`, the same widening the existing risk numbers use) because the model's own seasons swing less than real yields.
- **Typical one-season error** is read from `VALIDATION` (leave-one-year-out against NASS Iowa yields, `rmsePct`, about 10 points), not typed in. No interval is shown on the 44-season average because a bias shared by all seasons does not average out.
- **Safer Choice rule** (design choice, stated in the UI): not the option with the highest average net return; gives up at most the larger of $15 an acre or 20% of that average; stress-test worst season at least $50 an acre better and at least twice what it gives up.

## Evidence levels and the soil-health layer (`fieldevidence.js`, `src/conditions.js`)

- **Five levels** go on every score, finding, warning, likely cause and piece of advice (the field `evidence` in `/api/fieldhealth` and `/api/liveconditions`): `measured`, `satellite_indicator`, `model_estimate`, `possible_explanation`, `verify_in_field`. Page labels: Measured, Satellite Indicator, Model Estimate, Possible Explanation, Check In The Field.
- **Weather, soil moisture and air** are model estimates: ECMWF IFS (via Open-Meteo), Copernicus ERA5-Land and CAMS, and NASA POWER MERRA-2 are model forecasts or reanalyses, not a gauge or probe on the field. **NASA GIBS fire detections, Sentinel-2 indices, ESA WorldCover and the GLO-30 elevation model** are satellite indicators. **SoilGrids and USDA NRCS soil survey values** are model estimates (mapped). Our health index, quality score, yield guide and growth stage are model estimates (rules on the indices). Nothing in the live feeds is tagged "measured"; only the farmer's own soil test and field counts are.
- **Soil Health card rows**: organic carbon / organic matter, pH, nitrogen, CEC (SoilGrids 250 m, top 30 cm; organic matter = organic carbon x 1.724); water-holding capacity and runoff group (USDA NRCS soil survey, or SoilGrids where the survey has none); erosion risk (slope from GLO-30; classes under 2 / 2 to 5 / 5 to 9 / 9 or more percent are our rule of thumb, slope only); cover (Sentinel-2 scene-classification bare-soil share, one clear day); phosphorus, potassium, infiltration / structure and biological activity have no map or satellite value and read "Needs A Soil Test" or "Field Observation Needed".
- **The farmer's soil test** is kept only in the browser (`localStorage`, key `ecoshift-soil-tests-v1`) and sent with the health request so advice can use it; it is not stored on the server. Interpretation lines follow Iowa State University categories for corn and soybeans (P by Bray-1 / Mehlich-3: very low 0 to 8, low 9 to 15, optimum 16 to 20, high 21 to 30, very high 31 or more ppm; P by Olsen: 0 to 3, 4 to 8, 9 to 15, 16 to 20, 21 or more; K: 0 to 90, 91 to 130, 131 to 170, 171 to 200, 201 or more ppm; nitrate-N 25 ppm line for the late-spring nitrate test in corn; pH target 6.0 to 7.0, lime when below about 5.8 to 6.0). These were written from the published guides and not re-checked against the documents in this session; other states and labs use other lines, and the lab's own rating comes first.
- **How Rotations Affect Soil Health** note: "Published Research (not measured on this field)". EcoShift does not measure long-term soil-health change. Sources (links as known when written; the sandbox could not open most of them, so open them before relying on the details):
  - Iowa State University Extension, A General Guide for Crop Nutrient and Limestone Recommendations in Iowa (PM 1688): https://store.extension.iastate.edu/ (search "PM 1688")
  - Iowa State University Extension, Nitrogen Fertilization in Corn Production (PM 1714), and the Corn Nitrogen Rate Calculator (corn after soybean vs. corn after corn, nitrogen need): https://cnrc.agron.iastate.edu/
  - Iowa Nutrient Reduction Strategy, Iowa State University science assessment (cereal rye cover crops and nitrate loss in drainage water): https://www.nutrientstrategy.iastate.edu/
  - USDA NRCS, Soil Health (cover crops, residue, rotation, erosion): https://www.nrcs.usda.gov/conservation-basics/natural-resource-concerns/soil/soil-health
  - ISRIC SoilGrids 250 m: https://soilgrids.org/ ; USDA NRCS Soil Data Access: https://sdmdataaccess.nrcs.usda.gov/

## Global Data

Files are in `data/global/`. The scripts that build them are in `tools/global/`. All checksums are SHA-256. Downloads and checks were made on 30 December 2026. The app reads them through `GET /api/cropdata` (`cropdata.js`); see "Global Crops" and "Global Method" below.

### Before using any of it
- **Calendars are gap-filled.** A planting date in a cell does not mean the crop is grown there.
- **Calendars cover all land cells in the source** (67,420 cells of 0.5 degrees, from 55.75 S to 83.75 N, no Antarctica), including deserts and ice where nothing is grown. There is no calendar here for chickpea, lentil or oats.
- **GDHY is an estimate, not a field measurement.** It combines satellite vegetation data with national statistics from FAO. It ends in 2016, and many cells are empty in 1981 and 2016. Its harvested areas are fixed at the year 2000 pattern. Do not present a cell value as a farm's or a district's measured yield.
- **FAOSTAT prices are national farm-gate averages** for a year. They are not the price a farmer will get at a local market, and not today's price.
- **FAOSTAT yields are national averages.** Each row carries FAO's flag: A official, E estimated, I imputed, X from another organisation.
- **Rotation effects are averages from field trials.** Use only rows marked `verified=yes`. None of them predicts the result on one farm.

### Datasets

**GDHY gridded yields** (`gdhy_*.json.gz`)
- Iizumi and Sakai, Global dataset of historical yields, v1.2 and v1.3 aligned version. https://doi.org/10.1594/PANGAEA.909132
- File: https://store.pangaea.de/Publications/IizumiT_2019/gdhy_v1.2_v1.3_20190128.zip , SHA-256 `731d03171ff9a5afb4837f51d6941fb58085ee69c62e767810e9395756648c76`
- License CC BY 4.0. 0.5 degree cells, 1981 to 2016, t/ha. Maize and rice (main and second season), wheat (winter and spring), soybean.
- Processing (`fetch.py`, `build.py`): longitude turned to -180..180, values rounded to 2 decimals, cells with no value in any year left out. Maize and rice use the zip's `maize_major` and `rice_major` folders. The zip also has `maize`, `rice` and `wheat` folders that differ from these; we do not use them.
- Check: an earlier build used third-party netCDF copies on Zenodo (records 25078533, 25078582, 25078662, 25078720, 25078781, 25078862, 24986356). Compared with the original, every cell and year was identical (largest difference 0, same empty cells). The files here are now built from the original.
  - `fdf052508617fac9a0054ef1dfac55a5704a9843393c249567aa196d27a5809d` gdhy_maize.json.gz
  - `477327c375ce42366901e9f432929e1afc4014c6c57ecfd9e82a2bcd724a6492` gdhy_maize_second.json.gz
  - `3b4b2a383d2ff61f97eedc8d5c2bdb7ff12ca27117ae784fc32be7ebf2b5b6c0` gdhy_rice.json.gz
  - `cfb8cc0aa3e45e3b521a80a77398fc15cfb95f8548e902abc7fe46bf214735b5` gdhy_rice_second.json.gz
  - `127422b38193044e0fd3f2435e523bc77de498627442ceac4333e04f1efb15bd` gdhy_soybean.json.gz
  - `c495fc64fd29f1d5ccce40cd680d75dcdc62cd74649487c8af73f6f2dd1bc018` gdhy_spring_wheat.json.gz
  - `6e89cd6273023211263942fc875964d1c3f4a362955f84246f29228eb6bcb4d1` gdhy_winter_wheat.json.gz

**FAOSTAT harvested area** (`fao_country_area.csv.gz`)
- Production: Crops and livestock products (QCL), element "Area harvested", 2020-2024, from https://bulks-faostat.fao.org/production/Production_Crops_Livestock_E_All_Data_(Normalized).zip , downloaded 31 December 2026, SHA-256 `c5835418c18f9322e7decbd6800f93a216eaae3cdfa31acb08f0518c0c6d6853`. License CC BY 4.0. Built by `tools/global/fao_area.py`.
  - `2c54fc1711e026146de246addf7ec170887caa57b2647bc933b05215c698ed22` fao_country_area.csv.gz
- Used only to choose the crop assumed when the farmer does not say what they grow.

**GGCMI Phase 3 crop calendar** (`calendar_*.json.gz`)
- Jaegermeyr et al. 2021, version 1.01. https://doi.org/10.5281/zenodo.5062513 , license CC BY 4.0.
- 0.5 degree cells. A typical planting and maturity day of year, rainfed and irrigated; it is not a yearly series.
- Processing (`build.py`): day numbers rounded; every cell with a value in the source is kept (the source has no values over ocean, so no mask of ours is applied). Each file carries a `warning` that values are gap-filled. The downloaded netCDF files matched the MD5 sums in the Zenodo record.
  - `d6e66e2d1c4176bc202eae2d226132ab218cb1da3c8824156ea3653eee945606` calendar_barley.json.gz
  - `e2a3a1d23b2e900ed1b399e56baf155c6d7a7a2cfcf1a9c9886fe2f0b91bf6dc` calendar_beans.json.gz
  - `245efa0e45e3f2f53634fb12ebf7b144bb1adc2d3eafec26fdcd23c4b68c357e` calendar_cassava.json.gz
  - `4e008d83cb68f1c99a99ac0c2fa4545d61cc9bd3823ac8c0f7a99f0e9b522a31` calendar_cotton.json.gz
  - `e2f647185f96f4b01689a99e3c80da30943aadc522c5e3545c6188bb86a6f92c` calendar_groundnut.json.gz
  - `4be1f75c5c1c7cb60e9fd454071cf9e3bcebcc8db44f78611ee41807ee999864` calendar_maize.json.gz
  - `347e28dac0182d4eb83fd45745cc8a123f90aa8b839ef152169c66354b814057` calendar_millet.json.gz
  - `3b2cd7bb96c8141a691f5aafb375a1cd089f5a186bfb2590175c69a1a1143a12` calendar_peas.json.gz
  - `ebe43a4aebe09abf6f77410d9b92d536c0e39f64750936407266c9e610011bb1` calendar_potato.json.gz
  - `a56a0d00b2cb859d56c970a248f05fb892f45022c444065d4d5884f77186f5fb` calendar_rapeseed.json.gz
  - `90d28760e4670be417b5cea0f4453e8008fcea2647dbad88b4718e7af853f3e4` calendar_rice.json.gz
  - `c56a1831fd8a0fb85ce94a7ff2346c4d95ce4f27a5ccc4e672d2a9caf7f9214f` calendar_rye.json.gz
  - `1dabdd5b1a40f80f72f5fdcc9616e47676e8d4f8d504bf63b00a293322a42e27` calendar_sorghum.json.gz
  - `62c7091910fec17a57abf231ddc8c206041b4bae7a6182051c3a8284dc7ab0ea` calendar_soybean.json.gz
  - `d3f37cf56998ea50d14980b0bf9f3d6b2821d1828094efa55ca0fab2caf420f0` calendar_spring_wheat.json.gz
  - `d52ad74a4bbd5eb437e5a1502707f31f9e838c263eb3aff50d30e50dcd571a80` calendar_sugarcane.json.gz
  - `588c9db45dd0756e3f9e92764c0cb1324cd2ab7d8d1dea7e398e29bc0c25eebf` calendar_sunflower.json.gz
  - `5d7adc1924cba76432a0efdb608383b626dc74e55cbff0965f06e4ad92062d96` calendar_winter_wheat.json.gz

**FAO-56 crop tables** (`fao56_crops.csv`)
- Allen et al. 1998, FAO Irrigation and Drainage Paper 56, tables 11, 12, 22 and 24. https://www.fao.org/4/x0490e/x0490e0b.htm and https://www.fao.org/4/x0490e/x0490e0e.htm
- License: the paper is an FAO publication from 1998. We have not checked its reuse terms (unverified).
- No grid and no years: general crop values. Processing (`fao56.py`): read from the HTML tables.
  - `1b2baa9db9202a27f9d23d58aba1611fb6b322c5b49a4e29f15d58f4076b752e` fao56_crops.csv

**FAOSTAT yields and prices** (`fao_country_yield.csv.gz`, `fao_country_price.csv.gz`, `fao_missing.csv.gz`)
- FAO. FAOSTAT, licence CC BY 4.0 (https://www.fao.org/contact-us/terms/db-terms-of-use/en/). Accessed 30 December 2026.
- Bulk files from https://bulks-faostat.fao.org/production/ :
  - Production_Crops_Livestock_E_All_Data_(Normalized).zip (updated 31 December 2025), `c5835418c18f9322e7decbd6800f93a216eaae3cdfa31acb08f0518c0c6d6853`
  - Prices_E_All_Data_(Normalized).zip (updated 9 October 2026), `327f70a2230032d3966d6e9583ec5caf0e9416aa9fd91b444e02f6b8665c984d`
  - Exchange_rate_E_All_Data_(Normalized).zip (updated 16 September 2026), used only to find currency codes
- Country level. Yields 2010 to 2024 (t/ha, converted from kg/ha). Prices 2015 to 2024, annual, USD and local currency per tonne.
- Processing (`fao.py`): regions and groups dropped; the "China" total dropped in favour of mainland, Hong Kong, Macao and Taiwan; "Sudan (former)" dropped. FAOSTAT's area files give UN M49 numbers, which we turned into ISO3 with the ISO 3166-1 table of the `iso-codes` package.
- Currency: the price file does not name the currency. A code is filled in when an official exchange rate for that country and year turns the local price into the USD price within 2% (`currency_confirmed=yes`). If there is no USD price, the code comes from the exchange rate file and is marked `no`. If the two prices do not fit any official rate, the code is left empty.
- Items: "Rice" is paddy rice. Beans, peas, chickpea and lentil are the dry crops. Cotton is seed cotton, unginned.
- `fao_missing.csv.gz` lists every country and crop pair with no yield or no price (among countries that have any).
  - `90831800ba479b30561eb35f25cf5dcfd9d6d3b922472479b6b8669aec6e31bc` fao_country_yield.csv.gz
  - `47c3d0e1b607da2b61a7131b43a8e6c83e218d1e2dad55999c747b4b7887a8ca` fao_country_price.csv.gz
  - `70624e86d228d5d319238dcd76ed91f67772bf747e9c0ab074434d5be4ac88d7` fao_missing.csv.gz

**Rotation effects** (`rotation_effects.csv`, written by `rotation.py`)
- Read in full text and marked `yes`: Zhao et al. 2022, https://pmc.ncbi.nlm.nih.gov/articles/PMC9395539/ ; Mudare et al. 2025, https://pmc.ncbi.nlm.nih.gov/articles/PMC12572145/ . The two compare against different things: Zhao against a non-legume crop before, Mudare against the same crop before.
- Marked `no`, because the paper could not be opened: Angus et al. 2015, Cernay et al. 2018, Seifert et al. 2017.
- No standard errors or per-row sample sizes were found in the text for most rows, so `se` and most of `n` are empty.
  - `bd3089aff102a3881eea7acde153931d6f9b9838071b55ace366de60afb7c1d4` rotation_effects.csv

**Country codes** (`iso_country_codes.csv`)
- ISO 3166-1 two-letter and three-letter codes, from the Debian `iso-codes` package 4.16.0 (LGPL-2.1-or-later).
  - `761aca560dbb083c6e81a8c999c0940dc8af71290226f17db679ad237c397b9d` iso_country_codes.csv

### Finding a farm's country
Photon (`https://photon.komoot.io/reverse?lat=..&lon=..`) returns a two-letter `countrycode`; turn it into ISO3 with `iso_country_codes.csv`. Checked on 30 December 2026 for France, India, Kenya, Brazil and Australia: all correct. A remote point in the Australian outback returned nothing until `&radius=500` (km) was added; `src/questionnaire.js` now sends it. The built page `public/deepdive/index.html` changes only when it is rebuilt. If it still returns nothing, ask the farmer to pick the country. The data is from OpenStreetMap, which requires attribution.

## Global Crops

The crop library (`src/croplib.js`) holds 20 crops. Coefficients are from `data/global/fao56_crops.csv` (FAO-56; the values are typed into `croplib.js` and `tests/croplib.test.js` compares them with the CSV). Kc is initial / mid-season / end (Table 12), rooting depth in m and p are Table 22, Ky is Table 24 (FAO Irrigation and Drainage Paper 33), stage lengths are Table 11.

| Crop | Kc | Rooting depth, p | Ky | Stage rows (days) | What is our own assumption |
|---|---|---|---|---|---|
| Maize | 0.3 / 1.2 / 0.475 | 1.0-1.7, 0.55 | 1.25 | 6 maize (grain) rows | Kc end: middle of 0.60-0.35 |
| Wheat, spring type | 0.3 / 1.15 / 0.325 | 1.0-1.5, 0.55 | 1.15 | Barley/Oats/Wheat rows | Kc end: middle of 0.25-0.4 |
| Wheat, winter type | 0.7 (0.4 frozen soil) / 1.15 / 0.325 | 1.5-1.8, 0.55 | 1.05 | Winter Wheat rows | "frozen soil" = coldest month below 0 C; Kc end middle |
| Rice | 1.05 / 1.2 / 0.75 | 0.5-1.0, 0.20 | none, 1 used | Rice rows | Ky; Kc end middle of 0.90-0.60; paddy rule below |
| Sorghum (grain) | 0.3 / 1.05 / 0.55 | 1.0-2.0, 0.55 | 0.9 | Sorghum rows | Kc mid: middle of 1.00-1.10 |
| Millet | 0.3 / 1.0 / 0.3 | 1.0-2.0, 0.55 | none, 1 used | Millet rows | Ky |
| Barley | 0.3 / 1.15 / 0.25 | 1.0-1.5, 0.55 | none, 1 used | Barley/Oats/Wheat rows | Ky |
| Oats | 0.3 / 1.15 / 0.25 (FAO-56 Table 12, not in the CSV) | 1.0-1.5, 0.55 (Table 22) | none, 1 used | Barley/Oats/Wheat rows | Ky |
| Cereal rye | as winter wheat | as winter wheat | none, 1 used | Winter Wheat rows | all coefficients borrowed from winter wheat; Ky |
| Soybean | 0.4 / 1.15 / 0.5 | 0.6-1.3, 0.50 | 0.85 | Soybeans rows | |
| Groundnut | 0.4 / 1.15 / 0.6 | 0.5-1.0, 0.50 | 0.70 | Groundnut rows | |
| Beans, dry | 0.4 / 1.15 / 0.35 | 0.6-0.9, 0.45 | 1.15 | Beans (dry) rows | |
| Peas, dry | 0.4 / 1.15 / 0.3 | 0.6-1.0, 0.40 | 1.15 | Peas rows | |
| Lentil | 0.4 / 1.10 / 0.3 | 0.6-0.8, 0.50 | none, 1 used | Lentil rows | Ky |
| Chickpea | 0.4 / 1.0 / 0.35 | 0.6-1.0, 0.50 | none, 1 used | lentil rows | stage shares borrowed; Ky |
| Potato | 0.5 / 1.15 / 0.75 | 0.4-0.6, 0.35 | 1.1 | Potato rows | "30/45" read as 37.5 |
| Cassava (year 1) | 0.3 / 0.8 / 0.3 | 0.5-0.8, 0.35 | none, 1 used | Cassava year 1 | Ky |
| Cotton | 0.35 / 1.175 / 0.6 | 1.0-1.7, 0.65 | 0.85 | Cotton rows | middles of the Kc ranges |
| Sunflower | 0.35 / 1.075 / 0.35 | 0.8-1.5, 0.45 | 0.95 | Sunflower row | Kc mid middle of 1.0-1.15 |
| Canola / rapeseed | 0.35 / 1.075 / 0.35 | 1.0-1.5, 0.60 | none, 1 used | sunflower row | stage shares borrowed; Kc mid middle; Ky |

Sources: FAO-56, https://www.fao.org/4/x0490e/x0490e0b.htm (Tables 11, 12) and https://www.fao.org/4/x0490e/x0490e0e.htm (Tables 22, 24). "none, 1 used": FAO-56 Table 24 gives no factor, so harvest is taken to fall in step with water use. The screen says so.

Other data: GGCMI Phase 3 calendar, GDHY yields, FAOSTAT yields and prices, and the rotation effects are described under "Global Data" above. GGCMI has no calendar for chickpea, lentil or oats: those use the farmer's planting month or the old rule of thumb, and say so. U.S. bushel weights used only for display (USDA standard): maize, sorghum and rye 56 lb; wheat and soybean 60 lb; barley 48 lb; oats 32 lb.

## Global Method

**Which model a field uses.** A U.S. field whose crops are corn and soybeans keeps the fitted Iowa model, unchanged. Every field outside the U.S., any field with another crop, and a corn or soybean field growing two crops in a year use the crop library. If the files cannot be read and the farm has only corn and soybeans, the earlier behaviour is kept.

**Water balance.** Daily FAO-56 balance on the farm's own NASA POWER weather and soil. Stage lengths are the Table 11 row whose total is closest to the GGCMI season, stretched to it (our choice; the row's region is not matched). Kc follows the FAO-56 curve. p is adjusted by 0.04 x (5 - ETc). Table 22's smaller rooting depth is used when irrigated, the larger when rainfed, as its note says. Our assumptions, as in the corn and soybean model: runoff shares, bare soil Kc 0.30 over 1 m, a season search that starts a year early at 25% depletion (with last year's crop), roots reaching full depth at the start of mid-season.

**Yield.** Ya/Ym = 1 - Ky (1 - ETa/ETc) over the whole season (FAO-33). No heat, frost, waterlogging, pest or nutrient effect changes the harvest figure, and nothing is fitted (temperature only decides which crops are offered and whether a harvest figure is shown: see "Crop Suitability" and "Plausible Harvests"). A field's normal season is its median of this factor over all past seasons under its current plan; if that median is under 0.2, no harvest figure is given. Percent of normal is capped at 125.

**Irrigation and paddy rice.** "Irrigated" means water whenever the easily available water is used up (FAO-56 chapter 8); the water needed is reported. Irrigated rice is a labelled simplification: it is taken as never short of water (ponding is not simulated). Rainfed rice follows its water like any crop, with p = 0.20.

**Planting date.** GGCMI for the farm's 0.5 degree cell (rainfed, or irrigated when irrigating); a planting month the farmer gives replaces it for the first crop; otherwise the rule of thumb in `calendar.js`. GGCMI values are gap-filled: a date does not mean the crop is grown there.

**Normal yield.** The farmer's own figure if given; else GDHY: a least-squares straight line through the cell's values (at least 10 years, reaching 2012 or later), read at the last year with a value; else the FAOSTAT national mean of the last 5 years; else the farmer is asked. No neighbouring cell is used for a figure. A published figure must also pass "Plausible Harvests" below.

## Plausible Harvests

Some published figures cannot be true. GDHY for the square at Nakuru, Kenya (highlands, about 1,850 m) reads about 11 t/ha of rice on its trend, with single years from 1 to 17, while Kenya's best national year in FAOSTAT is under 7. A few FAOSTAT national averages are many times any other country's. Our own rule:

- **A limit for each crop** (from all countries): 1.5 times the 95th percentile of countries' averages over their last five years in `fao_country_yield.csv.gz`. A national average above it is not used.
- **GDHY square:** not used when its trend is above that limit, or above 1.5 times the best year FAOSTAT records for the country. The national average is used instead, and the screen says why. The record check (correlation) is skipped for that square.
- The farmer's own harvest is never limited.
- `tests/truth.test.js` runs every library crop at six farms and checks that every harvest shown is between 0 and 1.5 times the highest national yield FAOSTAT records for the crop.

**No harvest figure for a crop that will not ripen.** When the temperature check ("Crop Suitability", which the yield records overrule) leaves a crop out, the crop gets no t/ha, no percent of normal and no money anywhere. The screen says "Not expected to ripen here in most years (X of N seasons), so no harvest figure", X being the seasons that failed, with the reason.

**Crop assumed when the farmer does not say** (outside the U.S.): of the crops that pass the temperature check at the farm (or are recorded grown there) and that FAOSTAT records in the country in the last five years, the one with the largest harvested area (`fao_country_area.csv.gz`, mean of 2020-2024); where there is no area, the largest recorded yield. The screen names it and says why.

**Money.** Price and cost boxes: outside the U.S., per tonne and per hectare in the country's currency (per bushel or pound and per acre if the farmer switches to U.S. units); on U.S. farms, $ per bushel (per pound where there is no standard bushel) and per acre. Revenue = tonnes per hectare x the latest FAOSTAT national producer price in local currency (only rows whose currency is confirmed) or the farmer's own price. Costs are the farmer's; profit is shown only when they are given. Iowa budgets are used only for U.S. corn and soybeans.

**Preceding crop.** Only rows marked `verified=yes`, read at run time. Two comparisons are kept apart: Zhao et al. 2022 (after a legume against after a non-legume) and Mudare et al. 2025 (after a different crop against after the same crop). Which crops each group word covers is our reading (`GROUPS` and `precedeScore` in `croplib.js`). Regional and sub-group rows are quoted, not applied; a row whose interval reaches zero counts as no effect. The effect is applied only as the difference from how the field is normally run, so it is not added twice to a normal yield that already includes it. These are world trial averages, not results for one field.

**Check against records.** For a single crop planted and harvested in the same calendar year with a GDHY record, the screen reports the correlation between the model's and the record's year-to-year differences (trend removed, at least 15 seasons). GDHY is itself an estimate. Yield records exist only for maize, rice, wheat and soybean. The library was checked against GDHY for those four (VALIDATION.md, "Worldwide Check"): in most places it was further from the record than the yield trend, so it is not a validated yield forecast. The other crops are not checked at all.

**Suggestions.** A crop switch is suggested only when the farmer's own costs and prices show a gain, or when the field would grow the same crop twice running and a verified effect favours another. Comparisons are available for every crop that passes the temperature check ("Crop Suitability").


## Crop Suitability

The harvest model sees only water, so on its own it could suggest a crop that cannot grow at a place (and such a crop gets no harvest figure: see "Plausible Harvests"). `L.temperature` (`src/croplib.js`, called from `src/engine.js`) checks temperature on the farm's own observed NASA POWER record (the what-if sliders do not change it). A crop the rules below leave out is not on the option cards, the comparison sentence and the suggestions, and is listed with the reason under "Crops Left Out Here". The farmer's current crop is never removed; if the check doubts it, the sentence says so. A crop the farmer asks for still runs, with the reason and without a harvest figure. The U.S. corn and soybean model is not touched by this.

### Sources (opened and read on 30 December 2026)
- **AquaCrop**: FAO, AquaCrop Reference Manual version 7.3, July 2026, Annex I (page numbers below) and Annex II. Base and upper temperature, degree-days, heat at pollination. https://www.fao.org/docs/devbuildingforwardbetterlibraries/default-document-library/annexesaquacropv73.pdf , SHA-256 `9eb3c1a2135933c2feb2741dfed042a6452f89674c7c06fce68d4fde57bc8836`. Degree-day method 3 is in chapter 3 of version 7.2, https://www.fao.org/media/docs/aquacroplibraries/default-document-library/chapter3aquacropversion7-2.pdf .
- **Kenya AEZ**: Kassam, van Velthuizen, Fischer and Shah, Agro-ecological land resources assessment for agricultural development planning: a case study of Kenya, Main Report (FAO and IIASA, 1991; FAO 1993). Table 5.3 (optimum temperature by crop group), Table 5.5 (mean temperature range and growth-cycle length), Table 5.6 (suitability by thermal zone) and the text under 5.1.2. https://www.fao.org/4/t0737e/T0737E08.htm , SHA-256 `03b41335a62801d5b86d1cf993d8aa10c9d27d5b91ca0bf65871e8ec141b6b9f`.
- **Frost**: Snyder and de Melo-Abreu, Frost protection: fundamentals, practice and economics, FAO Environment and Natural Resources Series 10, 2005, vol. 1, Table 4.5, p. 81 (after Ventskevich 1958). https://www.fao.org/4/y7223e/y7223e00.pdf , SHA-256 `cdc0750d7fdba7275380f4eb07a9b69672e6004470d864f1a73e937c5c3cf926`.
- **FAO Irrigation and Drainage Paper 66**, herbaceous crops (https://www.fao.org/4/i2800e/i2800e07.pdf), for the note on short-season maize.
- Not used: Sánchez et al. 2014 and Luo 2011 could not be opened from the build machine, and FAO ECOCROP was not reachable. No value is taken from them.

Every value is in `data/global/crop_temperatures.csv`, with a `verified` column; `tests/suitability.test.js` compares it with the code.

| Crop | Base / optimum / upper °C | Degree-days used | Mean while growing °C | Frost, early / later °C | Source pages |
|---|---|---|---|---|---|
| Maize | 8 / 20-35 / 30 | not used (1450 published) | at least 15 | -3 / -3 | AquaCrop p. 8, 10; AEZ; frost table |
| Wheat, spring | 0 / 15-20 / 26 | 1500 | 10 to 22.5 | -10 / -4 | AquaCrop p. 40, 42; AEZ; frost table |
| Wheat, winter | 0 / 15-20 / 26 | 1500 | at most 22.5 | not checked | AquaCrop p. 40, 42; AEZ |
| Rice | 8 / 25-30 / 30 | 1500 | at least 20 | -1 / -1 | AquaCrop p. 20, 22; AEZ; frost table |
| Sorghum | 8 / 20-35 / 30 | none published | at least 15 | -3 / -3 | AquaCrop p. 52; AEZ; frost table |
| Millet (pearl) | none / 30-35 / none | none | at least 20 | -3 / -3 | AEZ; frost table |
| Barley | 0 / 15-20 / 15 | not used (single value) | 10 to 22.5 | -8 / -4 | AquaCrop p. 44; AEZ; frost table |
| Oats | none / 15-20 / none | none | 10 to 22.5 | -9 / -4 | AEZ; frost table |
| Soybeans | 5 / 25-30 / 30 | 2000 | at least 17.5 | -4 / -3 | AquaCrop p. 24, 26; AEZ; frost table |
| Groundnuts | none / 25-30 / none | none | at least 20 | -1 / -1 | AEZ; frost table (germination value only) |
| Dry beans | 9 / 15-20 / 30 | not used (single calibration) | 10 to 25 | -6 / -4 | AquaCrop Annex II Table 15; AEZ; frost table |
| Potatoes | 2 / 15-20 / 26 | 800 | 10 to 22.5 | -3 / -2 | AquaCrop p. 12; AEZ; frost table |
| Cassava | 10 / 25-30 / 30 | none published | at least 17.5 | no value in the table | AquaCrop Annex II; AEZ |
| Cotton | 12 / none / 35 | 1200 | at least 20 | -2 / -3 | AquaCrop p. 4, 6; AEZ; frost table |
| Dry peas, lentils | none | none | not checked | -8 / -4 | frost table only |
| Sunflowers | 4 / none / 30 | not used (medium to late cultivars) | not checked | -6 / -3 | AquaCrop p. 32, 34; frost table |

**Not checked at all:** cereal rye, chickpeas, canola (rapeseed). No threshold was verified for them, and their cards say so.

### How a season is judged
- **Mean temperature** over the calendar season, against the range for which the AEZ study rates any growth cycle of the crop other than "N". Thermal zone 1 is read as above 25 °C (the report prints this footnote inconsistently). For maize and sorghum the report's own 15 °C floor is used.
- **Degree-days** only where AquaCrop publishes a cultivar range: its low end is the requirement. It is a calibrated cultivar, not the earliest that exists. Maize is not gated this way, because short-season cultivars are used in cooler places and the 1450 figure would wrongly drop maize around Chartres.
- **Frost**: a night at or below the colder end of the published range before the crop is ripe.
- **Heat at flowering** (AquaCrop's pollination threshold) is a note on the card, never a reason to leave a crop out.

### Our own choices (DESIGN)
- The check fails when fewer than half of the seasons meet the needs. What a fail does is set out under "What a Fail Does".
- It is tried at its own calendar date, a planting month the farmer gave, and the local maize and spring wheat dates; the best counts, because a calendar entry for a crop not grown there is gap-filled. Winter wheat, rye and cassava use their own date only. At another crop's date the season is no shorter than the shortest cycle in AEZ Table 5.5.
- A degree-day crop may run past the calendar date, up to the longest cycle in Table 5.5, FAO-56 Table 11 or the calendar.
- A season over 200 days for barley, oats, peas or lentils is an autumn sowing: mean temperature and frost are not applied to it. Winter wheat is not frost checked and has no lower mean limit.
- Frost "early" covers the first FAO-56 stage; "later" the rest.
- The heat note appears when it happens in more than a quarter of seasons.

### Grown in the country, and nearby
- If FAOSTAT records no yield for the country in the last five years of the file, the card says "Not commonly grown in <country> (FAO ...)". It is a note only.
- For maize, rice, wheat and soybeans: if neither the farm's GDHY square nor any of the eight around it has a yield in any year, it says "Not grown in this area in the yield records (GDHY)". A note only. Single empty squares are not used, because GDHY has holes (the square at Ludhiana has no rice or wheat record). Wheat counts as recorded if either type is.
- A nearby-area check (MapSPAM 2020, https://doi.org/10.7910/DVN/SWPENT) is **not built**: Harvard Dataverse answered HTTP 429 to every request.

### What a Fail Does
- **Recorded here.** GDHY has at least 10 years of the crop in the farm's 0.5 degree square or one of the eight around it: the crop is never left out. The card says "Grown here in the yield records (GDHY)", and a failed temperature check is a note only ("Temperature caution only"). A square whose usual value is above what is believable ("Plausible Harvests") does not count, and if the farm's own square is such a one, its records are not used (at Nakuru, Kenya, the rice record reads about twice Kenya's best year, so rice stays left out).
- **Maize, wheat, rice and soybeans near records.** Within 4 squares (about 200 km) of a believable record, the calibrated limits below decide. A crop that passes them but fails the published ones carries the caution note. Farther away, the published limits decide.
- **Crops with no GDHY record anywhere.** Left out only when the published check fails in more than 80% of seasons and FAOSTAT records no harvest of it in the country in the last five years. Otherwise it carries the caution note.
- A crop with a caution and no record here is never assumed as the farmer's crop or suggested as a switch.

### Calibrated Limits (our own, not published)
The published limits left out crops in places where the records show them grown for decades: a mean temperature ceiling of 22.5 °C from a Kenya study (wheat), and degree-days of one bred variety (soybeans, 2,000; rice, 1,500). `tools/calibrate_temperature.js` loosens them on a sample stratified by 10 degree block: up to 5 squares with at least 10 years of the crop from every block where GDHY has one (seed 20261231, `data/temperature_calibration_cells.json`, NASA POWER daily temperature 1981-2025, the app's own check and planting dates). For a share q, each gate alone is loosened only as far as needed for q of the squares to pass; q rises from 97.5% until all gates together pass 97.5%. No gate is made stricter. Results are in `data/temperature_calibration.json`; the weather is not in git (hashes in `raw/calibration_temperature/HASHES.txt`).

| Crop | Squares (blocks) | Published | Calibrated | Sample passing, published then calibrated |
|---|---|---|---|---|
| Maize | 617 (129) | mean at least 15 °C; frost -3 °C | mean at least 9.5 °C; frost -5 °C | 93.4% then 97.7% |
| Wheat, spring | 313 (64) | mean 10 to 22.5 °C; 1,500 degree-days; frost -10 / -4 °C | mean 9 to 29 °C; others unchanged | 80.8% then 98.1% |
| Wheat, winter | 420 (86) | mean at most 22.5 °C; 1,500 degree-days | mean at most 28 °C; 950 degree-days | 87.4% then 97.6% |
| Soybeans | 264 (56) | mean at least 17.5 °C; 2,000 degree-days; frost -4 / -3 °C | mean at least 8 °C; 400 degree-days; frost -5 / -4 °C | 80.3% then 98.1% |
| Rice | 507 (108) | mean at least 20 °C; 1,500 degree-days; frost -1 °C | mean at least 12.5 °C; 700 degree-days; frost -3 °C | 85.2% then 97.6% |

The calibrated limits are wide, the soybean and rice ones very wide. Many squares that fail the published limits are mountain country, where the 50 km weather square is colder than the valleys the crop grows in. That is why the calibrated limits apply only near records, always with a caution, and never as a suggestion.

### Limits
The thresholds are general values, some from a single country study, applied world wide. NASA POWER gives one value for a square about 50 km wide, so a valley or a slope can differ. Nothing here says a crop will be profitable, sold or managed well.
