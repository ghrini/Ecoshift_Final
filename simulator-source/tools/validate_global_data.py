#!/usr/bin/env python3
"""Step 1 of the worldwide check (tools/validate_global.py): pick the test cells and download their weather and soil.

    python3 tools/validate_global_data.py --select          # writes data/validation_global_cells.json (seeded, repeatable)
    python3 tools/validate_global_data.py --weather         # NASA POWER daily, about one request a second
    python3 tools/validate_global_data.py --soil            # ISRIC SoilGrids, at most about 5 requests a minute

Downloads are cached in raw/global_validation/ (one gzipped JSON per cell) and are not asked for twice.
raw/global_validation/HASHES_power.txt and HASHES_soil.txt hold the SHA-256 of each downloaded body (before gzip).
"""
import argparse, concurrent.futures, gzip, hashlib, json, pathlib, random, threading, time, urllib.error, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / 'raw' / 'global_validation'
CELLS = ROOT / 'data' / 'validation_global_cells.json'
SEED = 20261230
MIN_YEARS = 25
UA = {'User-Agent': 'fieldshift-simulator'}

# Boxes: (lat min, lat max, lon min, lon max). A box is a sampling frame, not a country border.
BOXES = {
    'US Midwest': (38, 45, -97, -83), 'US Great Plains': (34, 41, -103, -96), 'Northern Plains and Prairies': (46, 54, -112, -96),
    'Brazil': (-30, -10, -58, -45), 'Argentina': (-39, -30, -65, -57), 'Western Europe': (43, 54, -4, 10),
    'Eastern Europe and Ukraine': (44, 54, 20, 40), 'India Punjab and Gangetic plain': (24, 32, 74, 88), 'India central': (18, 26, 73, 82),
    'China North Plain': (32, 40, 112, 120), 'China Northeast': (41, 49, 121, 131), 'Southeast Asia': (5, 22, 95, 108),
    'East Africa': (-11, 14, 30, 42), 'Southern Africa': (-34, -15, 17, 36), 'West Africa': (6, 15, -16, 14), 'Australia': (-39, -22, 114, 153),
    'Russia and Kazakhstan': (50, 56, 55, 85),
    # rice only: areas where rice is mainly rainfed (our judgement; we have no irrigation map per cell)
    'Thailand, Laos and Cambodia': (12, 19, 101, 107), 'East India': (18, 24, 80, 87), 'West Africa (rice)': (6, 12, -15, -3),
    'Tanzania': (-11, -3, 31, 39), 'Brazil North and Centre': (-16, -3, -58, -43),
}
# crop -> (GDHY file, regions, cells asked for per region)
PLAN = {
    'maize': ('maize', ['US Midwest', 'Brazil', 'Argentina', 'Western Europe', 'Eastern Europe and Ukraine', 'India Punjab and Gangetic plain', 'China North Plain',
                        'China Northeast', 'Southeast Asia', 'East Africa', 'Southern Africa', 'West Africa', 'Australia'], 8),
    'wheat_winter': ('winter_wheat', ['US Great Plains', 'US Midwest', 'Argentina', 'Brazil', 'Western Europe', 'Eastern Europe and Ukraine',
                                      'India Punjab and Gangetic plain', 'China North Plain', 'Southern Africa', 'East Africa'], 9),
    'wheat_spring': ('spring_wheat', ['Northern Plains and Prairies', 'Russia and Kazakhstan', 'Eastern Europe and Ukraine', 'China Northeast', 'Australia',
                                      'East Africa', 'Southern Africa'], 10),
    'soybean': ('soybean', ['US Midwest', 'Brazil', 'Argentina', 'Western Europe', 'China North Plain', 'China Northeast', 'India central',
                            'Southern Africa', 'West Africa'], 9),
    'rice': ('rice', ['Thailand, Laos and Cambodia', 'East India', 'West Africa (rice)', 'Tanzania', 'Brazil North and Centre'], 14),
}


def read_gz(p):
    with gzip.open(p, 'rt') as f:
        return json.load(f)


def select():
    cal = {c: read_gz(ROOT / 'data' / 'global' / f'calendar_{v[0]}.json.gz') for c, v in PLAN.items()}
    out = {'seed': SEED, 'minYears': MIN_YEARS, 'boxes': BOXES, 'cells': [], 'frames': []}
    for crop, (gname, regions, n) in PLAN.items():
        g = read_gz(ROOT / 'data' / 'global' / f'gdhy_{gname}.json.gz')['cells']
        fields = cal[crop]['fields']
        i_p = fields.index('rf_planting_doy' if 'rf_planting_doy' in fields else 'rf_planting_doy_season1')
        for region in regions:
            a, b, c, d = BOXES[region]
            # one seeded order of all cells of a box, shared by the crops, so a cell's weather is downloaded once for several crops
            keys = [f'{a + 0.25 + i * 0.5:.2f},{c + 0.25 + j * 0.5:.2f}' for i in range(int((b - a) * 2)) for j in range(int((d - c) * 2))]
            random.Random(f'{SEED}|{region}').shuffle(keys)
            ok = [k for k in keys if k in g and sum(v is not None for v in g[k]) >= MIN_YEARS and k in cal[crop]['cells']
                  and cal[crop]['cells'][k][i_p] is not None]
            out['frames'].append({'crop': crop, 'region': region, 'eligible': len(ok), 'taken': min(n, len(ok))})
            for k in ok[:n]:
                lat, lon = map(float, k.split(','))
                out['cells'].append({'crop': crop, 'region': region, 'cell': k, 'lat': lat, 'lon': lon})
    CELLS.write_text(json.dumps(out, indent=1))
    by = {}
    for x in out['cells']:
        by[x['crop']] = by.get(x['crop'], 0) + 1
    print('cell-crops', len(out['cells']), by, 'unique cells', len({x['cell'] for x in out['cells']}))


def unique_cells():
    seen = {}
    for x in json.loads(CELLS.read_text())['cells']:
        seen.setdefault(x['cell'], (x['lat'], x['lon']))
    return seen


lock = threading.Lock()


def save(kind, key, body):
    d = RAW / kind
    d.mkdir(parents=True, exist_ok=True)
    (d / f'{key}.json.gz').write_bytes(gzip.compress(body, 9, mtime=0))
    with lock:
        with open(RAW / f'HASHES_{kind}.txt', 'a') as f:
            f.write(f'{hashlib.sha256(body).hexdigest()}  {kind}/{key}.json\n')


def get(url, timeout=90):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return r.read()


class Pace:
    def __init__(self, gap):
        self.gap, self.next, self.lock = gap, 0.0, threading.Lock()

    def wait(self):
        with self.lock:
            now = time.time()
            at = max(now, self.next)
            self.next = at + self.gap
        time.sleep(at - now)


def weather():
    pace = Pace(1.1)
    todo = [(k, v) for k, v in unique_cells().items() if not (RAW / 'power' / f'{k}.json.gz').exists()]
    print('weather to fetch', len(todo), flush=True)

    def one(item):
        key, (lat, lon) = item
        # the same request the app makes (fieldgeo.js nasaPowerWeather)
        url = ('https://power.larc.nasa.gov/api/temporal/daily/point?parameters=T2M_MAX,T2M_MIN,PRECTOTCORR,ALLSKY_SFC_SW_DWN,T2MDEW,WS2M'
               f'&community=AG&longitude={lon:.4f}&latitude={lat:.4f}&start=19811116&end=20251115&format=JSON')
        for attempt in range(5):
            pace.wait()
            try:
                body = get(url)
                assert 'T2M_MAX' in json.loads(body)['properties']['parameter']
                save('power', key, body)
                return True
            except Exception as e:
                print('weather retry', key, e, flush=True)
                time.sleep(10 * (attempt + 1))
        return False

    with concurrent.futures.ThreadPoolExecutor(4) as ex:
        done = 0
        for ok in ex.map(one, todo):
            done += 1
            if done % 25 == 0:
                print('weather', done, '/', len(todo), flush=True)
    print('weather finished', flush=True)


DEPTHS = [('0-5cm', 50), ('5-15cm', 100), ('15-30cm', 150), ('30-60cm', 300), ('60-100cm', 400), ('100-200cm', 500)]


def usable(j):
    """the test farmfit.js soilGrids makes: at least 500 mm of the profile with both water contents"""
    L = {l['name']: {d['label']: d['values']['mean'] for d in l['depths']} for l in j['properties']['layers']}
    return sum(th for d, th in DEPTHS if L.get('wv0033', {}).get(d) is not None and L.get('wv1500', {}).get(d) is not None) >= 500


def soil():
    pace = Pace(12.5)
    todo = [(k, v) for k, v in unique_cells().items() if not (RAW / 'soil' / f'{k}.json.gz').exists()]
    print('soil to fetch', len(todo), flush=True)
    for n, (key, (lat, lon)) in enumerate(todo):
        q = ''.join(f'&depth={d}' for d, _ in DEPTHS)
        answer, failed = None, 0
        # the app's three tries (fieldgeo.js): the point, then about 2 and 5 km away
        for dla, dlo in ((0, 0), (-0.015, 0.015), (0.04, -0.05)):
            url = (f'https://rest.isric.org/soilgrids/v2.0/properties/query?lon={lon + dlo:.4f}&lat={lat + dla:.4f}'
                   f'&property=wv0033&property=wv1500&property=clay&property=sand{q}&value=mean')
            body = None
            for attempt in range(3):
                pace.wait()
                try:
                    body = get(url, 60)
                    break
                except Exception as e:
                    print('soil retry', key, e, flush=True)
                    time.sleep(20 * (attempt + 1))
            if body is None:
                failed += 1
                break
            if usable(json.loads(body)):
                answer = {'at': [round(lat + dla, 4), round(lon + dlo, 4)], 'response': json.loads(body)}
                break
        if answer is None and failed:
            print('soil FAILED', key, flush=True)        # left out of the cache: the model run records a medium loam
            continue
        save('soil', key, json.dumps(answer or {'at': None, 'response': None}, separators=(',', ':')).encode())
        if (n + 1) % 20 == 0:
            print('soil', n + 1, '/', len(todo), flush=True)
    print('soil finished', flush=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--select', action='store_true')
    ap.add_argument('--weather', action='store_true')
    ap.add_argument('--soil', action='store_true')
    a = ap.parse_args()
    if a.select:
        select()
    if a.weather:
        weather()
    if a.soil:
        soil()
