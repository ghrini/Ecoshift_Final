#!/usr/bin/env python3
"""Step 1 of the temperature calibration (tools/calibrate_temperature.js): the sample of places where GDHY records each crop, and their weather.

    python3 tools/calibrate_temperature_data.py --select    # writes data/temperature_calibration_cells.json (seeded, repeatable)
    python3 tools/calibrate_temperature_data.py --weather   # NASA POWER daily maximum and minimum temperature, about one request a second

The sample is stratified by 10 degree block: from every block where GDHY has a cell with at least 10 years of the crop (and a GGCMI
calendar), up to PER_BLOCK cells are drawn in a seeded random order. Every growing region is in it, however small.
Downloads are cached in raw/calibration_temperature/ (not in git); HASHES.txt there holds the SHA-256 of each body.
"""
import argparse, concurrent.futures, gzip, hashlib, json, math, pathlib, random, threading, time

import validate_global_data as G

ROOT = G.ROOT
RAW = ROOT / 'raw' / 'calibration_temperature'
CELLS = ROOT / 'data' / 'temperature_calibration_cells.json'
SEED = 20261231
PER_BLOCK = 5
MIN_YEARS = 10
CROPS = {'maize': 'maize', 'wheat_winter': 'winter_wheat', 'wheat_spring': 'spring_wheat', 'soybean': 'soybean', 'rice': 'rice'}


def select():
    out = {'seed': SEED, 'perBlock': PER_BLOCK, 'minYears': MIN_YEARS, 'blockDegrees': 10, 'crops': {}}
    for crop, name in CROPS.items():
        g = G.read_gz(ROOT / 'data' / 'global' / f'gdhy_{name}.json.gz')['cells']
        cal = G.read_gz(ROOT / 'data' / 'global' / f'calendar_{name}.json.gz')['cells']
        blocks = {}
        for k in sorted(g):
            if sum(v is not None for v in g[k]) >= MIN_YEARS and k in cal:
                lat, lon = map(float, k.split(','))
                blocks.setdefault((math.floor(lat / 10) * 10, math.floor(lon / 10) * 10), []).append(k)
        cells = []
        for b in sorted(blocks):
            keys = blocks[b][:]
            random.Random(f'{SEED}|{b}').shuffle(keys)      # one order per block, shared by the crops, so weather is fetched once
            cells += keys[:PER_BLOCK]
        out['crops'][crop] = {'grownCells': sum(len(v) for v in blocks.values()), 'blocks': len(blocks), 'cells': cells}
    CELLS.write_text(json.dumps(out, separators=(',', ':')) + '\n')
    print({k: (v['blocks'], len(v['cells'])) for k, v in out['crops'].items()}, 'unique', len(unique()))


def unique():
    d = json.loads(CELLS.read_text())
    return sorted({k for v in d['crops'].values() for k in v['cells']})


def weather():
    pace = G.Pace(1.05)
    d = RAW / 'power'
    d.mkdir(parents=True, exist_ok=True)
    lock = threading.Lock()
    todo = [k for k in unique() if not (d / f'{k}.json.gz').exists()]
    print('weather to fetch', len(todo), flush=True)

    def one(key):
        lat, lon = map(float, key.split(','))
        url = ('https://power.larc.nasa.gov/api/temporal/daily/point?parameters=T2M_MAX,T2M_MIN'
               f'&community=AG&longitude={lon:.4f}&latitude={lat:.4f}&start=19811116&end=20251115&format=JSON')
        for attempt in range(5):
            pace.wait()
            try:
                body = G.get(url)
                assert 'T2M_MAX' in json.loads(body)['properties']['parameter']
                (d / f'{key}.json.gz').write_bytes(gzip.compress(body, 9, mtime=0))
                with lock, open(RAW / 'HASHES.txt', 'a') as f:
                    f.write(f'{hashlib.sha256(body).hexdigest()}  power/{key}.json\n')
                return True
            except Exception as e:
                print('retry', key, e, flush=True)
                time.sleep(10 * (attempt + 1))
        return False

    with concurrent.futures.ThreadPoolExecutor(4) as ex:
        for n, _ in enumerate(ex.map(one, todo), 1):
            if n % 100 == 0:
                print('weather', n, '/', len(todo), flush=True)
    print('weather finished', flush=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--select', action='store_true')
    ap.add_argument('--weather', action='store_true')
    a = ap.parse_args()
    if a.select:
        select()
    if a.weather:
        weather()
