# Build the app's EPA snapshot: real ECHO rows for the permits Outfall ships with.
# Usage: python3 -I build-bundle.py <rawroot> <refdir> <outdir> <per_state> <chunk_size> <full_ids,comma> <cutoff YYYY-MM>
#   rawroot/<ST>/dmrs_fy<FY>_<ST>.csv.gz, qncr_/permits_/enforcement_/facilities_<ST>.csv.gz (slice-national.py)
# Selection rule (stated in the app's rule book): OH and PA permits with at least one month over a
# monthly-average limit between Oct 2022 and the cutoff; majors first, then in SHA-1 order of the
# permit id; <per_state> per state; plus the named casebook permits.
# Months after the cutoff are written as per-permit report files the user imports ("reports/").
import csv, gzip, sys, collections, json, os, hashlib
ROOT, REF, OUT, PER, CH, FULL, CUT = sys.argv[1:8]
PER = int(PER); CH = int(CH); FULL = [x for x in FULL.split(',') if x]
FYS = ['2023', '2024', '2025', '2026']
cy, cm = map(int, CUT.split('-')); CUTI = cy*12 + cm - 1
stat = {r['STATISTICAL_BASE_CODE']: r for r in csv.DictReader(open(f'{REF}/REF_STATISTICAL_BASE.csv'))}
grp = {r['PARAMETER_CODE']: r['SNC_FLAG'] for r in csv.DictReader(open(f'{REF}/REF_PARAMETER.csv'))}
def num(x):
    try: return float(x)
    except: return None
def mi(d): m, dd, y = d.split('/'); return int(y)*12 + int(m) - 1
def mk(i): return f'{i//12}-{i%12+1:02d}'
def isover(q, L, v):
    return {'<=': v > L, '=': v > L, '<': v >= L, '>=': v < L, '>': v <= L}.get(q)
def severity(q, L, v):
    pct = ((L - v) if q in ('>=', '>') else (v - L)) / L * 100 if L else (1e9 if isover(q, L, v) else 0)
    return (bool(isover(q, L, v)), pct)
def g(path): return gzip.open(path, 'rt', encoding='latin-1', newline='')
os.makedirs(f'{OUT}/chunks', exist_ok=True); os.makedirs(f'{OUT}/reports', exist_ok=True)
permits = []
for ST in ('OH', 'PA'):
    lim = {}; vals = collections.defaultdict(dict); later = collections.defaultdict(list); over = collections.defaultdict(set)
    for fy in FYS:
        for r in csv.DictReader(g(f'{ROOT}/{ST}/dmrs_fy{fy}_{ST}.csv.gz')):
            if r['LIMIT_TYPE_CODE'] != 'ENF': continue
            sb = stat.get(r['STATISTICAL_BASE_CODE'], {})
            monthly = sb.get('STATISTICAL_BASE_MONTHLY_AVG') == 'A'
            p = r['EXTERNAL_PERMIT_NMBR']
            if not monthly and p not in FULL: continue
            L = num(r['LIMIT_VALUE_STANDARD_UNITS']); q = r['LIMIT_VALUE_QUALIFIER_CODE']
            if L is None or q not in ('<=', '=', '<', '>=', '>'): continue
            k = (p, r['PERM_FEATURE_NMBR'], r['PARAMETER_CODE'], r['MONITORING_LOCATION_CODE'], r['STATISTICAL_BASE_CODE'])
            m = mi(r['MONITORING_PERIOD_END_DATE'])
            if m < 2022*12+9: continue
            lim[k] = {'outfall': k[1], 'parameter': k[2], 'name': r['PARAMETER_DESC'], 'location': k[3], 'statBase': k[4],
                      'statDesc': sb.get('STATISTICAL_BASE_SHORT_DESC') or sb.get('STATISTICAL_BASE_DESC', ''), 'monthlyAvg': monthly,
                      'qualifier': q, 'limit': L, 'unit': r['STANDARD_UNIT_DESC'], 'group': grp.get(k[2], '')}
            v = num(r['DMR_VALUE_STANDARD_UNITS'])
            # the limit in force that month, and its unit, travel with the value (seasonal limits differ, and
            # concentration and load rows can share one series key)
            row = [mk(m), v, r['NODI_CODE'], r['VIOLATION_CODE'], r['RNC_DETECTION_CODE'], r['VALUE_RECEIVED_DATE'], L, q, r['STANDARD_UNIT_DESC']]
            if m > CUTI:
                later[k].append(row); continue
            prev = vals[k].get(m)
            # keep the worst value of the month (over beats within, then the larger percent), as EPA's comparison does
            if prev is None or (v is not None and not r['NODI_CODE'] and (prev[1] is None or prev[2] or severity(q, L, v) > severity(prev[7], prev[6], prev[1]))):
                vals[k][m] = row
            if monthly and v is not None and not r['NODI_CODE'] and isover(q, L, v): over[p].add(m)
    names = {r['EXTERNAL_PERMIT_NMBR']: r for r in csv.DictReader(g(f'{ROOT}/{ST}/permits_{ST}.csv.gz'))}
    fac = {r['NPDES_ID']: r for r in csv.DictReader(g(f'{ROOT}/{ST}/facilities_{ST}.csv.gz'))}
    qn = collections.defaultdict(list)
    for r in csv.DictReader(g(f'{ROOT}/{ST}/qncr_{ST}.csv.gz')):
        if r['YEARQTR'] >= '20231': qn[r['NPDES_ID']].append([r['YEARQTR'], r['HLRNC'], int(r['NUME90Q'] or 0)])
    enf = collections.defaultdict(list)
    for r in csv.DictReader(g(f'{ROOT}/{ST}/enforcement_{ST}.csv.gz')):
        enf[r['NPDES_ID']].append([r['SETTLEMENT_ENTERED_DATE'], r['ENF_TYPE_DESC'], r['AGENCY'], num(r['FED_PENALTY_ASSESSED_AMT']) or 0, num(r['STATE_LOCAL_PENALTY_AMT']) or 0, r['ENF_IDENTIFIER']])
    def major(p): return (names.get(p) or {}).get('MAJOR_MINOR_STATUS_FLAG') == 'M'
    # majors first, then a fixed pseudo-random order (SHA-1 of the permit id): no hand-picking
    cands = sorted(over, key=lambda p: (not major(p), hashlib.sha1(p.encode()).hexdigest()))
    print(ST, 'permits with a month over:', len(over), 'majors:', sum(1 for p in over if major(p)), file=sys.stderr)
    pick = cands[:PER] + [p for p in FULL if p.startswith(ST) and p not in cands[:PER]]
    for p in pick:
        ks = sorted(k for k in lim if k[0] == p)
        pr = names.get(p, {}); fa = fac.get(p, {})
        permits.append({
            'npdes': p, 'state': ST, 'name': (fa.get('FACILITY_NAME') or pr.get('PERMIT_NAME') or p).strip(),
            'city': (fa.get('CITY') or '').strip().title(), 'facilityType': pr.get('FACILITY_TYPE_INDICATOR', ''),
            'major': major(p), 'permitStatus': pr.get('PERMIT_STATUS_CODE', ''), 'water': (pr.get('STATE_WATER_BODY_NAME') or '').strip(),
            'full': p in FULL,
            'limits': [{'id': f'{p}/{k[1]}/{k[2]}/{k[3]}/{k[4]}', **lim[k]} for k in ks],
            'values': [[i, *row] for i, k in enumerate(ks) for _, row in sorted(vals[k].items())],
            'quarters': sorted(qn.get(p, [])),
            'enforcement': sorted(enf.get(p, []), key=lambda e: e[0][-4:] + e[0][:5]),
        })
        rep = [[i, *row] for i, k in enumerate(ks) for row in later.get(k, [])]
        if rep:
            json.dump({'npdes': p, 'rows': rep, 'limits': [f'{p}/{k[1]}/{k[2]}/{k[3]}/{k[4]}' for k in ks]},
                      open(f'{OUT}/reports/{p}.json', 'w'), separators=(',', ':'))
# casebook permits first so chunk 0 makes the first screen usable at once
permits.sort(key=lambda x: (x['npdes'] not in FULL, FULL.index(x['npdes']) if x['npdes'] in FULL else 0))
chunks = [permits[i:i+CH] for i in range(0, len(permits), CH)]
for i, c in enumerate(chunks):
    json.dump({'chunk': i, 'permits': c}, open(f'{OUT}/chunks/c{i:03d}.json', 'w'), separators=(',', ':'))
h = hashlib.sha256()
for i in range(len(chunks)): h.update(open(f'{OUT}/chunks/c{i:03d}.json', 'rb').read())
idx = {'chunks': len(chunks), 'permits': len(permits), 'limits': sum(len(p['limits']) for p in permits),
       'values': sum(len(p['values']) for p in permits), 'through': CUT, 'fiscalYears': FYS, 'casebook': FULL,
       'source': 'EPA ECHO ICIS-NPDES bulk downloads (npdes_dmrs_fy2023-2026.zip, npdes_downloads.zip), files dated 2026-12-13',
       'sha256': h.hexdigest()}
json.dump(idx, open(f'{OUT}/index.json', 'w'), indent=1)
print(json.dumps(idx))
