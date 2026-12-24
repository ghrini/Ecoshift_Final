# EcoShift UI checklist

Recorded on `fixes` at `78c065f`, before Round 2 edits. The Round 1 after screenshots are the Round 2 baseline. There are views at 390, 1024, and 1366 px in `node_modules/.ecoshift-qa/after`. Use this table to check each group of controls after moving it.

## Site shell and content

| Feature or control | Where it was on `fixes` | Round 2 status |
| --- | --- | --- |
| Skip to content, EcoShift logo and Home shortcut | Site header | Kept in the site header. The tab layout fit at every checked width. |
| Home, Project Details, Simulation, About Us, keyboard arrows, shareable tab hash | Main navigation | Works. All four tabs opened in the final width sweep; direct Project Details links also open the right view. |
| Open Simulation shortcut, loading message, simulator frame, retained simulator state across tabs | Site header and Simulation | Works. Open Simulation is hidden only while the simulator tab is open. The frame and loading path still work. |
| Start The Questionnaire, Try The Example Farm, bottom Open Simulation | Home hero and closing section | Kept on Home. Try The Example Farm opened Story County and Run Simulation returned the usual result. |
| Problem, rotation definition, solution, four steps, results and who the tool is for | Home, The Problem through What You Get | Kept in the same order. Longer context and figures moved under Read More beside their section. |
| Technical details, data, validation, field health and roadmap jump links | Home, in the relevant sections | Works. Home links still point to the same sections, and the testing link opens the Testing view. |
| Four screenshots and full-size links | Home, See It In Action | Kept all four pictures and full-size links. The longer drought caption moved under Read More. |
| NASA overview, Copernicus overview, roadmap, Project link and clickable map image | Home, below the screenshots | Kept in the same order with shorter opening text. |
| Synopsis, sticky jump links, five technical parts, diagrams, code example and any source links | Project Details, top and How It Works | Moved under How It Works and Jump to a section. All original jump targets opened in the correct view. |
| Field import, real-time conditions, field health, roadmap | Project Details, after the technical parts | Field sections are in How It Works. The roadmap is in What’s Next. |
| Aerial photo and map comparison slider, season film strip, all 14 county example links | Project Details, The Farm Art | Kept in How It Works. The comparison slider worked with an arrow key, and all 14 county links remain. |
| Story County numbers, helper list, NASA and other data, satellite check and credits | Project Details, One Farm, 44 Summers through Checked From Space | Story County numbers are in Testing, helpers are in How It Works, and the data and satellite check are in Data. Full source details remain under Read More. |
| Trust, privacy, validation charts and 14 counties, how to read results, model changes, lessons, questions and plans after the hackathon | Project Details, Why Farmers Can Trust It through After The Hackathon | Kept in Testing, except the research questions and future plans in What’s Next. The privacy statement and charts are unchanged. |
| Corn After Corn link and the 8.5% model yield effect | Project Details jump bar and crop-model section | Works. Jump to a section opens the same 8.5% paragraph in How It Works. |
| Open Simulation | Project Details closing section | Kept at the bottom of Project Details. |
| What We Built, team story and three profiles, values, challenge, live-site link, data credits, Open Simulation | About Us | Kept in order on About Us. Values, the longer challenge explanation and all 15 data credit entries are under Read More. |
| Site title and credit in the footer | Below the site tabs | Kept in the original footer. |

## Simulator

| Feature or control | Where it was on `fixes` | Round 2 status |
| --- | --- | --- |
| Welcome, Start, Use The Example Farm, Language, How We Use Your Answers | Questionnaire first screen | Works. First-screen language, privacy and Use The Example Farm checked. Full questionnaire path is part of the final sweep. |
| Name, address search and result choice, device location, nearest data county | Questionnaire | Pending |
| Acreage and last crop per field, tenure, lease, experience, practices, livestock, irrigation | Questionnaire | Pending |
| Soil survey, drainage, tile, slope, soil test, limits and notes, crop exclusions | Questionnaire | Pending |
| Contracted share, budget, trial size, ranked priorities, worries, buyers and other notes | Questionnaire | Pending |
| Back, Skip, Next, progress, review and per-answer Change, Start, Escape, save and reopen | Questionnaire | Pending |
| Your Farm and Change, Run Simulation, unsaved-changes indicator | Simulator top bar | Works. Change and Run Simulation remain in the top bar. Run and its change indicator checked. |
| Language picker and custom languages, translation fallback | Top bar and questionnaire welcome | Moved to More → Language. The welcome picker also remains. Live translation is part of the final sweep. |
| Guide launcher, welcome, steps, Next, Back, Finish, Skip, Stop, keyboard, Read Aloud | Top bar and guide overlay after first questionnaire run | Moved to More → How To Use This Page. The shortened guide and Escape/Finish paths are available. Read Aloud was checked with a test speech callback. |
| Weather presets by category, scenario descriptions, any past year, weather events and remove chips, reset | Weather panel | Moved to Change Settings → Weather. The section, season selection and rerun were checked. |
| Temperature, rain, wet/dry swings, extra heat sliders | Weather, More Options | Moved to Change Settings → Weather → More Options. Full settings check pending. |
| Field and crop plan selection, allowed and unavailable plans, reset | Crops panel | Moved to Change Settings → Crops. Opening it closed Weather as expected. |
| Trial acres, planting date, irrigation when eligible | Crops, More Options | Moved to Change Settings → Crops → More Options. Full settings check pending. |
| Crop price and ranking goal, reset | Prices & Costs panel | Moved to Change Settings → Prices & Costs. Opening it closed Crops as expected. |
| Fertilizer price, contracted share, Iowa cost-share | Prices & Costs, More Options | Moved to Change Settings → Prices & Costs → More Options. Full settings check pending. |
| Simulation, Farm Map, Advanced Near-Real-Time Conditions, expand and collapse | Simulation panel header | Moved view buttons below the large map. The third button reads Field Conditions. Expand Map is in More. Switching views and expanding were checked. |
| Simulated farm illustration, field labels, selection, details, date and weather, crop and stage colours, legend, credits and sources | Simulation map | The large map opens first. Selected field details are also available in Fields. |
| Fields list, field count, add and remove field | Simulation map, Fields legend | Moved behind Fields on the map. Keyboard selection and the selected field readout were checked. |
| Play and Pause, week slider, date, speed, event jumps, Space and arrow keys, map shortcut to Run when dirty | Simulation map, playback bar and keyboard | Moved behind Play The Season. Play, Pause and speed change checked. Full playback check pending. |
| Illustrated map and original photo, source attribution, retry, upload a photo, use default map | Farm Map view | Farm Map button now sits below the simulated map. View switch checked. Live rendering and upload are part of the final sweep. |
| Import Field, choose or drop a file, drag to map, file-format help, Iowa and California samples and downloads, progress, errors, reset | Simulation header and Import Field panel | Moved to More → Import Field. Opening, closing and both sample links were checked. Real imports are part of the final sweep. |
| Live location and weather, refresh, conditions summary, map and its layer toggles, warning pins and Show buttons | Advanced Near-Real-Time Conditions | Moved to the Field Conditions button below the map. View opens. Live results are part of the final sweep. |
| Weather, soil wetness, air, air quality, land and water, terrain, recent fire, plant cover and warning evidence | Advanced Near-Real-Time Conditions disclosures | Pending |
| Soil test inputs, save and remove tests, soil health and rotations | Advanced Near-Real-Time Conditions, soil details | Pending |
| Field Health, crop condition and scores, seasonal charts, advice, causes and sources | Advanced Near-Real-Time Conditions, Field Health | Pending |
| Farm-wide yield and dollar result, tested changes, per-field yields and worst-year verdicts | Results panel | Works. Results opens first with a calculated sentence, a planning limit and labelled yield bars. Worst-year and plan details are under See Details. |
| Scenario and sources, reasons, events, estimates and limits, show or hide details | Results panel | Moved to Results → See Details. The planning limit remains visible outside the disclosure. |
| 44-year strip, select a year, baseline and plan comparison, selected field | Results, See All 44 Years | Moved to Results → See Details → See All 44 Years. Opening the strip displayed 44 labelled year buttons. |
| Profit and cost breakdown, cost value overrides and reset, crop insurance coverage and premiums, risk and uncertainty | Results, finance details | Moved to Results → See Details. Full finance controls check pending. |
| Expand or collapse Results and Chat, scroll notes inside long panels | Results and Chat panel headers and bodies | Moved Expand Results And Chat to More. Expand and Collapse were checked. Panel scroll buttons have their own row. |
| Chat messages, input and Send, scenario rules and undo, AI fallback, rankings and comparison cards, More and helper trace | Chat panel | Moved to the Chat tab beside Results. Keyboard tabs, Send, the 2012 rule and history across switches were checked. |
| More below and More above | Between the simulation and 30-day outlook | Remains below the simulator. The buttons stay in their own rows. Full scroll check pending. |
| Next 30 Days, expand and collapse, warnings, retry, AI note when available, daily chart, day-by-day table, next harvest, sources | Below the simulator | Works. The outlook starts folded and opens from Next 30 Days. Live data is part of the final sweep. |
| Validation, model scope, data and map credit, standalone Back to EcoShift | Simulator footer and standalone header | Pending |
| Site keyboard navigation, visible focus, reduced-motion support, no sideways page scrolling | All views | Part A keyboard checks passed for the changed tabs and field selection. Three target widths fit. Full keyboard, zoom and responsive checks pending. |

## Part A handoff

The focused Chrome check used 390, 1024 and 1366 px. It exercised the map, the moved controls, Results and Chat, the shorter guide, and the folded outlook. It compared the visible example totals to Round 1. Part B changed the informational tabs only. Its final simulator check opened and ran the example farm.

While the local preview is running, open http://localhost:8789/round2-review to compare the three simulator screenshots.

## Final checks for the informational tabs

Chrome checked Home, all four Project Details views, About Us and the Simulator at 360, 390, 700, 720, 768, 820, 1024, 1100, 1180, 1280, 1366 and 1920 px. The checked pages fit without horizontal page scrolling. The browser opened the original Project Details jump targets and ran the Story County example farm. The normal-year result still displays about 99% of a normal crop and $13,800 after costs.

The content comparison found every original link destination, photo, diagram, section ID and number in the revised tabs. The site's privacy statement is verbatim. The simulator source, generated page and guide match the Part A commit.
