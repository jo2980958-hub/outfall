# Build the S2 seed bundle: N real permits (OH+PA) with any monthly-average exceedance, chunked.
# Usage: python3 -I spike-build-seed.py <rawroot> <refdir> <outdir> <FY,FY,..> <per_state> <chunk_size>
import csv, gzip, sys, collections, json, os
ROOT, REF, OUT, FYS, PER, CH = sys.argv[1:7]; FYS = FYS.split(','); PER = int(PER); CH = int(CH)
stat = {r['STATISTICAL_BASE_CODE']: r['STATISTICAL_BASE_MONTHLY_AVG'] for r in csv.DictReader(open(f'{REF}/REF_STATISTICAL_BASE.csv'))}
grp = {r['PARAMETER_CODE']: r['SNC_FLAG'] for r in csv.DictReader(open(f'{REF}/REF_PARAMETER.csv'))}
def num(x):
    try: return float(x)
    except: return None
os.makedirs(OUT, exist_ok=True)
allp = []
for ST in ('OH', 'PA'):
    lim = {}; vals = collections.defaultdict(dict); exm = collections.Counter()
    for fy in FYS:
        for r in csv.DictReader(gzip.open(f'{ROOT}/{ST}/dmrs_fy{fy}_{ST}.csv.gz', 'rt')):
            if r['LIMIT_TYPE_CODE'] != 'ENF' or stat.get(r['STATISTICAL_BASE_CODE']) != 'A': continue
            L = num(r['LIMIT_VALUE_STANDARD_UNITS'])
            if L is None or r['LIMIT_VALUE_QUALIFIER_CODE'] not in ('<=', '=', '<', '>=', '>'): continue
            k = (r['EXTERNAL_PERMIT_NMBR'], r['PERM_FEATURE_NMBR'], r['PARAMETER_CODE'], r['MONITORING_LOCATION_CODE'], r['STATISTICAL_BASE_CODE'])
            lim[k] = [*k, r['LIMIT_VALUE_QUALIFIER_CODE'], L, r['STANDARD_UNIT_DESC'], grp.get(r['PARAMETER_CODE'], ''), r['PARAMETER_DESC']]
            m, d, y = r['MONITORING_PERIOD_END_DATE'].split('/'); month = f'{y}-{m}'
            v = num(r['DMR_VALUE_STANDARD_UNITS'])
            vals[k][month] = [month, v, r['NODI_CODE'], r['VIOLATION_CODE'], r['RNC_DETECTION_CODE'], r['VALUE_RECEIVED_DATE']]
            if r['VIOLATION_CODE'] == 'E90': exm[(k[0], month)] += 1
    score = collections.Counter(p for p, _ in exm)
    for p, n in score.most_common(PER):
        ks = [k for k in lim if k[0] == p]
        allp.append({'npdes': p, 'state': ST, 'exceed_months': len({m for q, m in exm if q == p}),
                     'limits': [lim[k] for k in ks], 'values': [[i, *v] for i, k in enumerate(ks) for v in vals[k].values()]})
chunks = [allp[i:i+CH] for i in range(0, len(allp), CH)]
for i, c in enumerate(chunks):
    json.dump({'chunk': i, 'permits': c}, open(f'{OUT}/c{i:02d}.json', 'w'), separators=(',', ':'))
tot = sum(len(p['values']) for p in allp); lims = sum(len(p['limits']) for p in allp)
json.dump({'chunks': len(chunks), 'permits': len(allp), 'limits': lims, 'values': tot, 'fys': FYS}, open(f'{OUT}/index.json', 'w'))
print(len(allp), 'permits', len(chunks), 'chunks', lims, 'limits', tot, 'values')
