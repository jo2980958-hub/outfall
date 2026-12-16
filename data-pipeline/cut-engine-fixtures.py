# Cut golden fixtures for the engine's unit tests from real ECHO DMR rows. Expected values come
# from the oracle's own rules (s1-multiyear.py), never from the JavaScript engine.
# Usage: python3 -I cut-engine-fixtures.py <rawroot> <refdir> <cachedir> <outdir>
#   <cachedir>/oracle_<ST>.tsv.gz are oracle-dump.py outputs for OH and PA.
import csv, gzip, sys, json, collections, hashlib
RAW, REF, CACHE, OUT = sys.argv[1:5]
FYS = ['2023', '2024', '2025', '2026']
stat = {r['STATISTICAL_BASE_CODE']: r['STATISTICAL_BASE_MONTHLY_AVG'] for r in csv.DictReader(open(f'{REF}/REF_STATISTICAL_BASE.csv'))}
grp = {r['PARAMETER_CODE']: r['SNC_FLAG'] for r in csv.DictReader(open(f'{REF}/REF_PARAMETER.csv'))}
def num(x):
    try: return float(x)
    except: return None
def mi(d): m, dd, y = d.split('/'); return int(y)*12 + int(m) - 1
def judge(q, L, v):
    if q in ('<=', '='): ex = v > L
    elif q == '<': ex = v >= L
    elif q == '>=': ex = v < L
    elif q == '>': ex = v <= L
    else: return None
    pct = ((L-v) if q in ('>=', '>') else (v-L))/L*100 if L else (1e9 if ex else 0)
    return ex, pct

# ---- 1. single rows: every qualifier, over / at / within, NODI, zero limits, far-line boundaries
want = collections.Counter(); rows = []
CAP = 6
def take(kind, r, st):
    if want[kind] >= CAP: return
    want[kind] += 1
    v = num(r['DMR_VALUE_STANDARD_UNITS']); L = num(r['LIMIT_VALUE_STANDARD_UNITS']); q = r['LIMIT_VALUE_QUALIFIER_CODE']
    usable = r['LIMIT_TYPE_CODE'] == 'ENF' and v is not None and L is not None and not r['NODI_CODE'] and judge(q, L, v) is not None
    j = judge(q, L, v) if usable else None
    rows.append(dict(kind=kind, state=st, permit=r['EXTERNAL_PERMIT_NMBR'], outfall=r['PERM_FEATURE_NMBR'], parameter=r['PARAMETER_CODE'],
                     name=r['PARAMETER_DESC'], location=r['MONITORING_LOCATION_CODE'], statBase=r['STATISTICAL_BASE_CODE'],
                     periodEnd=r['MONITORING_PERIOD_END_DATE'], limitType=r['LIMIT_TYPE_CODE'], qualifier=q,
                     limitRaw=r['LIMIT_VALUE_STANDARD_UNITS'], valueRaw=r['DMR_VALUE_STANDARD_UNITS'], nodi=r['NODI_CODE'],
                     group=grp.get(r['PARAMETER_CODE'], ''), monthlyAvg=stat.get(r['STATISTICAL_BASE_CODE']) == 'A',
                     usable=usable, over=j[0] if j else None, pct=j[1] if j else None))
for st in ('OH', 'CO', 'MO', 'IL'):
    for r in csv.DictReader(gzip.open(f'{RAW}/{st}/dmrs_fy2025_{st}.csv.gz', 'rt')):
        q = r['LIMIT_VALUE_QUALIFIER_CODE']; v = num(r['DMR_VALUE_STANDARD_UNITS']); L = num(r['LIMIT_VALUE_STANDARD_UNITS'])
        if r['NODI_CODE'] and r['LIMIT_TYPE_CODE'] == 'ENF': take(f'nodi_{r["NODI_CODE"]}', r, st); continue
        if r['LIMIT_TYPE_CODE'] != 'ENF':
            take(f'limit_type_{r["LIMIT_TYPE_CODE"] or "blank"}', r, st); continue
        if v is None or L is None: take('no_number', r, st); continue
        j = judge(q, L, v)
        if j is None: take(f'qualifier_{q or "blank"}', r, st); continue
        side = 'over' if j[0] else ('at' if v == L else 'within')
        take(f'{q}_{side}', r, st)
        if L == 0: take(f'zero_limit_{side}', r, st)
        g = grp.get(r['PARAMETER_CODE'], '')
        line = {'1': 40.0, '2': 20.0}.get(g)
        if line and j[0] and abs(j[1]-line) < 1e-6: take(f'far_line_exact_g{g}', r, st)
        elif line and j[0] and line-1 < j[1] < line: take(f'far_line_just_under_g{g}', r, st)
        elif line and j[0] and line < j[1] < line+1: take(f'far_line_just_over_g{g}', r, st)
    if all(want[k] >= CAP for k in ('<=_over', '>=_over', '<=_within', '>=_within')) and st == 'IL': break
json.dump(rows, open(f'{OUT}/real-rows.json', 'w'), indent=0)
print('rows', len(rows), dict(want), file=sys.stderr)

# ---- 2. whole permits, four years, with the oracle's months-to-flag and quarter reading
for ST, N in (('OH', 160), ('PA', 80), ('MO', 40), ('MI', 40), ('CA', 40), ('IL', 40), ('CO', 40)):
    exp = collections.defaultdict(lambda: {'timeline': [], 'quarters': []}); permits = set()
    for line in gzip.open(f'{CACHE}/oracle_{ST}.tsv.gz', 'rt'):
        t = line.rstrip('\n').split('\t')
        if t[0] == 'P': permits.add(t[1])
        elif t[0] == 'M': exp[t[1]]['timeline'].append([int(t[2]), int(t[3])])
        elif t[0] == 'Q': exp[t[1]]['quarters'].append([t[2], int(t[3])])
    flagged = sorted(p for p in permits if any(f for _, f in exp[p]['quarters']))
    calm = sorted(p for p in permits if p not in set(flagged))
    h = lambda p: hashlib.sha256(p.encode()).hexdigest()
    pick = set(sorted(flagged, key=h)[:N//2] + sorted(calm, key=h)[:N//2])
    lo = (int(FYS[0])-1)*12 + 9; hi = int(FYS[-1])*12 + 8
    lim = collections.defaultdict(dict); reads = collections.defaultdict(list)
    for fy in FYS:
        for r in csv.DictReader(gzip.open(f'{RAW}/{ST}/dmrs_fy{fy}_{ST}.csv.gz', 'rt')):
            p = r['EXTERNAL_PERMIT_NMBR']
            if p not in pick or r['LIMIT_TYPE_CODE'] != 'ENF': continue
            v = num(r['DMR_VALUE_STANDARD_UNITS']); L = num(r['LIMIT_VALUE_STANDARD_UNITS'])
            if v is None or L is None or r['NODI_CODE']: continue
            q = r['LIMIT_VALUE_QUALIFIER_CODE']
            if judge(q, L, v) is None: continue
            key = '|'.join((p, r['PERM_FEATURE_NMBR'], r['PARAMETER_CODE'], r['MONITORING_LOCATION_CODE'], r['STATISTICAL_BASE_CODE']))
            if key not in lim[p]:
                lim[p][key] = [len(lim[p]), key, stat.get(r['STATISTICAL_BASE_CODE']) == 'A', grp.get(r['PARAMETER_CODE'], '')]
            m = mi(r['MONITORING_PERIOD_END_DATE'])
            if lo <= m <= hi: reads[p].append([lim[p][key][0], m, v, q, L])
    out = []
    for p in sorted(pick):
        out.append({'permit': p, 'limits': [x[1:] for x in sorted(lim[p].values())], 'readings': reads[p], 'expect': exp[p]})
    json.dump({'state': ST, 'fys': FYS, 'lo': lo, 'hi': hi, 'permits': out}, open(f'{OUT}/permits-{ST}.json', 'w'), separators=(',', ':'))
    print(ST, len(out), 'permits', sum(len(x['readings']) for x in out), 'readings', file=sys.stderr)
