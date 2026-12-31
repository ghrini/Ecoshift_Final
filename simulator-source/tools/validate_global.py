#!/usr/bin/env python3
"""Worldwide check of the EcoShift crop library (src/croplib.js) against GDHY gridded yields, 1981-2016.

    python3 tools/validate_global_data.py --select      # the test cells (already saved in data/validation_global_cells.json)
    python3 tools/validate_global_data.py --weather     # downloads, cached in raw/global_validation/
    python3 tools/validate_global_data.py --soil
    python3 tools/validate_global.py [--md]             # runs the model, scores it, writes the results, chart and tested cells
Needs node, numpy, scipy and scikit-learn (the last two because tools/validate.py, whose robust_trend is used, imports them).
On a machine with a proxy, the downloads use HTTPS_PROXY.

For every test cell and crop
  Model    the app's own run (tools/validate_global_model.js): rainfed, GGCMI dates, percent of the cell's median modelled season, capped at 125.
  Match    a GDHY year is the HARVEST year (Iizumi & Sakai 2020: "harvesting year t"), so a modelled season is matched by the year it matures.
  Target   yield ratio = GDHY yield / robust trend (Tukey bisquare, tools/validate.py) fitted without that year. Only years with both.
  Baseline trend only: predicts ratio 1.
  Scores   Pearson r, RMSE of model and of trend (points), skill = 1 - RMSE/RMSE(trend), a 95% bootstrap interval of the skill (2000
           resamples of years), and how many of the 5 worst real years are among the model's 5 worst (ties share a place; chance is 25/n).
  Nothing is fitted to GDHY. Cells where the app gives no harvest figure (the crop is not expected to ripen, or the median modelled
  season is under 20% of the no-stress yield) are reported apart.
"""
import argparse, gzip, hashlib, json, math, pathlib, subprocess, sys
import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import validate as V                      # noqa: E402  (robust_trend)

ROOT = V.ROOT
GDHY = {'maize': 'maize', 'wheat_winter': 'winter_wheat', 'wheat_spring': 'spring_wheat', 'soybean': 'soybean', 'rice': 'rice'}
NAMES = {'maize': 'Maize', 'wheat_winter': 'Winter Wheat', 'wheat_spring': 'Spring Wheat', 'soybean': 'Soybeans', 'rice': 'Rainfed Rice'}
US_REGIONS = ('US Midwest', 'US Great Plains')   # here the app uses its Iowa model, not this library, for corn and soybeans
MIN_MATCHED = 25


def gz(p):
    with gzip.open(p, 'rt') as f:
        return json.load(f)


def skill_of(pred, obs):
    a, b = math.sqrt(np.mean((pred - obs) ** 2)), math.sqrt(np.mean((1 - obs) ** 2))
    return (1 - a / b if b > 0 else float('nan')), a * 100, b * 100


def interval(pred, obs, reps=2000, seed=7):
    rng = np.random.default_rng(seed)
    i = rng.integers(0, len(obs), (reps, len(obs)))
    a, b = np.mean((pred[i] - obs[i]) ** 2, axis=1), np.mean((1 - obs[i]) ** 2, axis=1)
    s = 1 - np.sqrt(a[b > 0] / b[b > 0])
    return [round(float(np.percentile(s, 2.5)), 3), round(float(np.percentile(s, 97.5)), 3)]


def worst5(pred, obs):
    """expected number of the 5 worst real years among the model's 5 worst, sharing places between tied model values"""
    cut = np.sort(pred)[4]
    below, tied = pred < cut - 1e-9, np.abs(pred - cut) <= 1e-9
    member = below.astype(float) + tied * ((5 - below.sum()) / tied.sum())
    return float(member[np.argsort(obs, kind='stable')[:5]].sum())


def score(cell, gdhy, first, by_planting=False):
    years = cell['planted'] if by_planting else cell['years']
    pairs = [(y, p, gdhy[y - first]) for y, p in zip(years, cell['pct']) if 0 <= y - first < len(gdhy) and gdhy[y - first] is not None]
    if len(pairs) < MIN_MATCHED:
        return {'n': len(pairs), 'skipped': f'fewer than {MIN_MATCHED} years with both a record and a modelled season'}
    yr = np.array([p[0] for p in pairs], float)
    pred = np.array([p[1] for p in pairs], float) / 100
    yv = np.array([p[2] for p in pairs], float)
    obs = np.zeros(len(yv))
    for i in range(len(yv)):
        tr = np.arange(len(yv)) != i
        t = float(V.robust_trend(yr[tr], yv[tr])(yr[i]))
        if t <= 0.05:
            return {'n': len(pairs), 'skipped': 'the record’s trend is at or near zero, so a yield ratio has no meaning'}
        obs[i] = yv[i] / t
    skill, rmse, rmse_t = skill_of(pred, obs)
    flat = float(np.std(pred)) < 0.005
    r = None if np.std(pred) == 0 else float(np.corrcoef(pred, obs)[0, 1])
    return {'n': len(yv), 'firstYear': int(yr[0]), 'lastYear': int(yr[-1]), 'r': None if r is None else round(r, 3),
            'rmse': round(rmse, 2), 'rmseTrend': round(rmse_t, 2), 'skill': round(skill, 4), 'skillCI95': interval(pred, obs),
            'worst5Hits': round(worst5(pred, obs), 2), 'worst5Chance': round(25 / len(yv), 2), 'modelFlat': flat,
            'sdModel': round(float(np.std(pred, ddof=1)) * 100, 1), 'sdRecord': round(float(np.std(obs, ddof=1)) * 100, 1),
            'meanErrorPts': round(float(np.mean(pred - obs)) * 100, 1)}


def summary(rows):
    s = [c for c in rows if 'skill' in c]
    out = {'cells': len(rows), 'scored': len(s), 'noFigure': sum(1 for c in rows if c['noFigure']),
           'notScored': sum(1 for c in rows if 'skipped' in c)}
    if not s:
        return out
    sk = np.array([c['skill'] for c in s])
    rs = [c['r'] for c in s if c['r'] is not None]
    out.update({
        'medianSkill': round(float(np.median(sk)), 3), 'q25': round(float(np.percentile(sk, 25)), 3), 'q75': round(float(np.percentile(sk, 75)), 3),
        'positive': int((sk > 0).sum()), 'sharePositive': round(float((sk > 0).mean()), 3),
        'clearlyBetter': int(sum(c['skillCI95'][0] > 0 for c in s)), 'clearlyWorse': int(sum(c['skillCI95'][1] < 0 for c in s)),
        'atLeast0_10': int((sk >= 0.10).sum()), 'medianR': round(float(np.median(rs)), 3) if rs else None,
        'worst5Hits': round(float(np.mean([c['worst5Hits'] for c in s])), 2), 'worst5Chance': round(float(np.mean([c['worst5Chance'] for c in s])), 2),
        'flat': sum(1 for c in s if c['modelFlat']),
        'medianSdModel': round(float(np.median([c['sdModel'] for c in s])), 1), 'medianSdRecord': round(float(np.median([c['sdRecord'] for c in s])), 1),
        'medianMeanErrorPts': round(float(np.median([c['meanErrorPts'] for c in s])), 1),
        'medianWaterMet': round(float(np.median([c['water'] for c in s])), 3)})
    return out


def pct(x):
    return f'{round(100 * x)}%'


def write_chart(rep):
    """public/images/validation-global.svg: median skill by region and crop, the middle half of the cells as a thin line."""
    X = lambda x0, v: x0 + (min(0.3, max(-0.5, v)) + 0.5) / 0.8 * 210
    cols = [(150, ['maize', 'soybean']), (640, ['wheat_winter', 'wheat_spring', 'rice'])]
    rh, head, top = 22, 34, 74
    height = lambda cs: sum(head + rh * sum(1 for g in rep['groups'] if g['crop'] == c) for c in cs)
    H = top + max(height(cs) for _, cs in cols) + 66
    a = rep['all']
    desc = (f"Median skill against a trend-only guess, by region and crop. Zero means no better than the yield trend. Over {a['scored']} scored cell-crops "
            f"the median is {a['medianSkill']:+.2f}; {a['positive']} are above zero, {a['clearlyBetter']} clearly above and {a['clearlyWorse']} clearly below. "
            "The thin line spans the middle half of the cells in each region.")
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 {H}" width="100%" role="img" aria-labelledby="t d" '
         'font-family="\'Plus Jakarta Sans\', system-ui, sans-serif" font-size="12">',
         '<title id="t">Worldwide check: model skill by region and crop</title>', f'<desc id="d">{desc}</desc>',
         '<rect x="20" y="18" width="12" height="10" fill="#D3AF7C"/><text x="38" y="27" fill="#e8e2d8">Better Than Trend (Median)</text>',
         '<rect x="222" y="18" width="12" height="10" fill="#9E6438"/><text x="240" y="27" fill="#e8e2d8">Worse Than Trend (Median)</text>',
         '<line x1="426" x2="450" y1="23" y2="23" stroke="#e8e2d8" stroke-opacity="0.8" stroke-width="1.4"/><text x="458" y="27" fill="#b4b2ac">Middle Half Of The Cells</text>',
         '<text x="940" y="27" fill="#b4b2ac" text-anchor="end">Right Column: Cells Above 0</text>']
    short = {'India Punjab and Gangetic plain': 'India, Punjab-Ganges', 'Northern Plains and Prairies': 'North Plains, Prairies',
             'Eastern Europe and Ukraine': 'E. Europe, Ukraine', 'Thailand, Laos and Cambodia': 'Thai., Laos, Camb.', 'Brazil North and Centre': 'Brazil North, Centre'}
    for x0, cs in cols:
        y = top
        x1 = x0 + 210
        for crop in cs:
            rows = sorted([g for g in rep['groups'] if g['crop'] == crop], key=lambda g: -g.get('medianSkill', -9))
            o.append(f'<text x="{x0 - 136}" y="{y + 14}" fill="#e8e2d8" font-size="13" font-weight="700">{NAMES[crop]}</text>')
            y += head - 10
            h = rh * len(rows)
            for v in (-0.4, -0.2, 0.0, 0.2):
                z = v == 0
                o.append(f'<line x1="{X(x0, v):.1f}" x2="{X(x0, v):.1f}" y1="{y}" y2="{y + h}" stroke="#808080" stroke-opacity="{0.8 if z else 0.18}" stroke-width="1"'
                         + (' stroke-dasharray="5 4"' if z else '') + '/>')
            for i, g in enumerate(rows):
                yy = y + i * rh
                o.append(f'<text x="{x0 - 8}" y="{yy + 15}" fill="#e8e2d8" text-anchor="end" font-size="11">{short.get(g["region"], g["region"])}</text>')
                if g['scored'] < 3:
                    o.append(f'<text x="{X(x0, 0) - 6:.1f}" y="{yy + 15}" fill="#b4b2ac" text-anchor="end" font-size="11">{"only " + str(g["scored"]) if g["scored"] else "none"} of {g["cells"]} cells scored</text>')
                    continue
                m = g['medianSkill']
                l, r = sorted((X(x0, 0), X(x0, m)))
                o.append(f'<rect x="{l:.1f}" y="{yy + 6}" width="{max(r - l, 1.5):.1f}" height="11" fill="{"#D3AF7C" if m > 0 else "#9E6438"}"/>')
                o.append(f'<line x1="{X(x0, g["q25"]):.1f}" x2="{X(x0, g["q75"]):.1f}" y1="{yy + 11.5}" y2="{yy + 11.5}" stroke="#e8e2d8" stroke-opacity="0.8" stroke-width="1.2"/>')
                for q in (g['q25'], g['q75']):
                    o.append(f'<line x1="{X(x0, q):.1f}" x2="{X(x0, q):.1f}" y1="{yy + 8.5}" y2="{yy + 14.5}" stroke="#e8e2d8" stroke-opacity="0.8" stroke-width="1.2"/>')
                o.append(f'<text x="{x1 + 42}" y="{yy + 15}" fill="#b4b2ac" text-anchor="end" font-size="11">{"0.00" if abs(m) < 0.005 else format(m, "+.2f")}</text>')
                o.append(f'<text x="{x1 + 90}" y="{yy + 15}" fill="#b4b2ac" text-anchor="end" font-size="11">{g["positive"]}/{g["scored"]}</text>')
            y += h
            for v, lab in ((-0.4, '-0.4'), (-0.2, '-0.2'), (0.0, '0'), (0.2, '+0.2')):
                o.append(f'<text x="{X(x0, v):.1f}" y="{y + 12}" fill="#b4b2ac" text-anchor="middle" font-size="10">{lab}</text>')
            y += 10
    o.append(f'<text x="480" y="{H - 28}" fill="#b4b2ac" text-anchor="middle">Skill: Right Of 0 = Closer To The GDHY Record Than Following The Yield Trend. Bars Are Cut Off At -0.5 And +0.3.</text>')
    o.append(f'<text x="480" y="{H - 10}" fill="#b4b2ac" text-anchor="middle">Rainfed Model, Not Fitted To These Yields. GDHY Is An Estimate, Not Field Measurements.</text>')
    o.append('</svg>')
    (ROOT.parent / 'public' / 'images' / 'validation-global.svg').write_text('\n'.join(o) + '\n')


def md_row(label, g):
    if 'medianSkill' not in g:
        return f'| {label} | 0 | - | - | - | - | - | - |'
    return (f'| {label} | {g["scored"]} | {g["medianSkill"]:+.3f} | {g["positive"]} ({pct(g["sharePositive"])}) | {g["clearlyBetter"]} | {g["clearlyWorse"]} | '
            f'{g["medianR"]:+.2f} | {g["worst5Hits"]:.1f} ({g["worst5Chance"]:.1f}) |')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--md', action='store_true')
    args = ap.parse_args()
    run = subprocess.run(['node', str(ROOT / 'tools' / 'validate_global_model.js')], capture_output=True, text=True)
    sys.stderr.write(run.stderr[-600:])
    run.check_returncode()
    m = json.loads(run.stdout)
    sel = json.loads((ROOT / 'data' / 'validation_global_cells.json').read_text())
    tables = {c: gz(ROOT / 'data' / 'global' / f'gdhy_{g}.json.gz') for c, g in GDHY.items()}
    cells, other = [], []
    for c in m['cells']:
        g = tables[c['crop']]
        rec, first = g['cells'][c['cell']], g['years'][0]
        s = None if c['noFigure'] else score(c, rec, first)
        if c['noFigure']:
            why = ('the app says the crop is not expected to ripen here in most years (temperature check)' if c['unripe'] else
                   'the median modelled season is under 20% of the no-stress yield')
            s = {'n': len([y for y in c['years'] if 0 <= y - first < len(rec) and rec[y - first] is not None]), 'skipped': 'the app gives no harvest figure: ' + why}
        row = {k: c[k] for k in ('crop', 'region', 'cell', 'lat', 'lon', 'soil', 'awc', 'plant', 'length', 'noFigure')}
        row['water'] = round(c['water'], 3)
        row.update(s)
        row['usIowaModel'] = c['region'] in US_REGIONS and c['crop'] in ('maize', 'soybean')
        cells.append(row)
        if not c['noFigure'] and c['planted'] != c['years']:
            a, b = score(c, rec, first, by_planting=True), s
            if 'skill' in a and 'skill' in b:
                other.append((b['skill'], a['skill']))
    cells.sort(key=lambda c: (c['crop'], c['region'], c['cell']))
    groups = []
    for f in sel['frames']:
        rows = [c for c in cells if c['crop'] == f['crop'] and c['region'] == f['region']]
        groups.append(dict({'crop': f['crop'], 'region': f['region'], 'eligibleCellsInBox': f['eligible']}, **summary(rows)))
    hashes = {k: hashlib.sha256((ROOT / 'raw' / 'global_validation' / f'HASHES_{k}.txt').read_bytes()).hexdigest() for k in ('power', 'soil')}
    soils = {}
    for c in {c['cell']: c['soil'] for c in cells}.values():
        soils[c] = soils.get(c, 0) + 1
    rep = {
        'method': 'see tools/validate_global.py', 'seed': sel['seed'], 'gdhyYears': [1981, 2016], 'weather': 'NASA POWER daily, seasons from 16 November 1981',
        'hashListSha256': hashes, 'uniqueCells': len({c['cell'] for c in cells}), 'soilPerCell': soils,
        'withoutWeather': m['missing'], 'all': summary(cells), 'crops': {k: summary([c for c in cells if c['crop'] == k]) for k in GDHY},
        'allOutsideUsCornSoy': summary([c for c in cells if not c['usIowaModel']]),
        'yearConventionCheck': {'cellCrops': len(other), 'note': 'only cell-crops whose season runs over New Year; median skill matched by harvest year (used) and by planting year',
                                'medianSkillHarvestYear': round(float(np.median([a for a, _ in other])), 3) if other else None,
                                'medianSkillPlantingYear': round(float(np.median([b for _, b in other])), 3) if other else None},
        'groups': groups, 'cells': cells}
    (ROOT / 'data' / 'validation_global.json').write_text(json.dumps(rep, indent=1) + '\n')

    keep = []
    for c in cells:
        keep.append({'crop': c['crop'], 'lat': c['lat'], 'lon': c['lon'], 'region': c['region'], 'n': c['n'], 'skill': c.get('skill'),
                     'skillCI95': c.get('skillCI95'), 'r': c.get('r'), 'worst5Hits': c.get('worst5Hits'), 'notScored': c.get('skipped'),
                     'usIowaModel': c['usIowaModel']})
    tested = {'what': 'Cells where the crop library was checked against GDHY yields 1981-2016 (tools/validate_global.py)',
              'notes': ['skill = 1 - RMSE/RMSE(trend only); above 0 means closer to the record than the trend. skillCI95 is its 95% interval.',
                        'GDHY is an estimate, not field measurements; a 0.5 degree cell is far larger than a farm; rainfed model only.',
                        'usIowaModel: for U.S. corn and soybeans the app uses its Iowa model, not the model checked here.',
                        'A crop or place with no cell here has not been checked.'],
              'cells': keep}
    (ROOT / 'data' / 'global' / 'tested_cells.json.gz').write_bytes(gzip.compress(json.dumps(tested, separators=(',', ':')).encode(), 9, mtime=0))
    write_chart(rep)

    print('all', rep['all'])
    for k in GDHY:
        print(k, rep['crops'][k])
    print('outside US corn/soy', rep['allOutsideUsCornSoy'])
    print('year check', rep['yearConventionCheck'])
    if args.md:
        head = ('| Region | Cells Scored | Median Skill | Above 0 | Clearly Above 0 | Clearly Below 0 | Median r | Worst-5 Hits (Chance) |\n'
                '|---|---|---|---|---|---|---|---|')
        for crop in GDHY:
            print(f'\n**{NAMES[crop]}**\n\n{head}')
            for g in sorted([g for g in groups if g['crop'] == crop], key=lambda g: -g.get('medianSkill', -9)):
                print(md_row(g['region'], g))
            print(md_row(f'**All {NAMES[crop].lower()}**', rep['crops'][crop]))
    for g in groups:
        print(f"{g['crop']:13s} {g['region']:32s} sc={g['scored']:2d} nofig={g['noFigure']} med={g.get('medianSkill')} pos={g.get('positive')} +={g.get('clearlyBetter')} -={g.get('clearlyWorse')} "
              f"r={g.get('medianR')} w5={g.get('worst5Hits')}/{g.get('worst5Chance')} flat={g.get('flat')} sd={g.get('medianSdModel')}/{g.get('medianSdRecord')} bias={g.get('medianMeanErrorPts')} water={g.get('medianWaterMet')}")


if __name__ == '__main__':
    main()
