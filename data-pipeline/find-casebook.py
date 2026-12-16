# Casebook candidates from one state's real ECHO rows (frozen spike definitions).
# Usage: python3 -I find-casebook.py <rawroot> <qncr.gz> <permits.gz> <enforcement.gz> <refdir> <ST> <out.json>
import csv, gzip, sys, collections, json
ROOT, QF, PF, EF, REF, ST, OUT = sys.argv[1:8]
FYS = ['2023', '2024', '2025', '2026']
stat = {r['STATISTICAL_BASE_CODE']: r['STATISTICAL_BASE_MONTHLY_AVG'] for r in csv.DictReader(open(f'{REF}/REF_STATISTICAL_BASE.csv'))}
grp = {r['PARAMETER_CODE']: r['SNC_FLAG'] for r in csv.DictReader(open(f'{REF}/REF_PARAMETER.csv'))}
def num(x):
    try: return float(x)
    except: return None
def mi(d): m, dd, y = d.split('/'); return int(y)*12 + int(m) - 1
def fyq(m):
    y, mo = divmod(m, 12); mo += 1; fy = y+1 if mo >= 10 else y; return f'{fy}{((mo-10) % 12)//3+1}'
def qstart(yq):
    fy, q = int(yq[:4]), int(yq[4]); y = fy-1; mo = 10+3*(q-1)
    if mo > 12: y += 1; mo -= 12
    return y*12 + mo - 1
def prevq(yq):
    fy, q = int(yq[:4]), int(yq[4]); return f'{fy-1}4' if q == 1 else f'{fy}{q-1}'
series = collections.defaultdict(dict); pname = {}
for fy in FYS:
    for r in csv.DictReader(gzip.open(f'{ROOT}/{ST}/dmrs_fy{fy}_{ST}.csv.gz', 'rt', encoding='latin-1')):
        if r['LIMIT_TYPE_CODE'] != 'ENF' or stat.get(r['STATISTICAL_BASE_CODE']) != 'A': continue
        v = num(r['DMR_VALUE_STANDARD_UNITS']); L = num(r['LIMIT_VALUE_STANDARD_UNITS'])
        if v is None or L is None or r['NODI_CODE']: continue
        q = r['LIMIT_VALUE_QUALIFIER_CODE']
        if q in ('<=', '='): ex = v > L
        elif q == '<': ex = v >= L
        elif q == '>=': ex = v < L
        elif q == '>': ex = v <= L
        else: continue
        pct = ((L-v) if q in ('>=', '>') else (v-L))/L*100 if L else (1e9 if ex else 0)
        key = (r['EXTERNAL_PERMIT_NMBR'], r['PERM_FEATURE_NMBR'], r['PARAMETER_CODE'], r['MONITORING_LOCATION_CODE'], r['STATISTICAL_BASE_CODE'])
        pname[key] = r['PARAMETER_DESC']
        m = mi(r['MONITORING_PERIOD_END_DATE']); cur = (ex, pct); prev = series[key].get(m)
        if prev is None or cur > prev: series[key][m] = cur
LO = qstart('20231'); HI = qstart('20264') + 2
def mtf(s, g, m):
    trc = {'1': 40.0, '2': 20.0}.get(g); best = 99
    for end in range(m, m+6):
        past = [s.get(k) for k in range(end-5, m+1)]; fut = end-m
        vm = sum(1 for x in past if x and x[0]); need = max(0, 4-vm)
        if need <= fut: best = min(best, need)
        if trc is not None:
            tm = sum(1 for x in past if x and x[0] and x[1] >= trc); need = max(0, 2-tm)
            if need <= fut: best = min(best, need)
    return best
perm = collections.defaultdict(dict); driver = collections.defaultdict(dict)
for key, s in series.items():
    p = key[0]
    for m in range(LO, HI+1):
        if any(k in s for k in range(m-5, m+1)):
            h = mtf(s, grp.get(key[2], ''), m)
            if h < perm[p].get(m, 99): perm[p][m] = h; driver[p][m] = f'{key[1]} {pname[key]}'
Q = {}
for r in csv.DictReader(gzip.open(QF, 'rt', encoding='latin-1')): Q[(r['NPDES_ID'], r['YEARQTR'])] = r['HLRNC']
names = {}; info = {}
for r in csv.DictReader(gzip.open(PF, 'rt', encoding='latin-1')):
    names[r['EXTERNAL_PERMIT_NMBR']] = r['PERMIT_NAME']; info[r['EXTERNAL_PERMIT_NMBR']] = (r['FACILITY_TYPE_INDICATOR'], r['MAJOR_MINOR_STATUS_FLAG'], r['PERMIT_STATUS_CODE'])
enf = collections.defaultdict(list)
for r in csv.DictReader(gzip.open(EF, 'rt', encoding='latin-1')):
    if r['NPDES_ID'].startswith(ST): enf[r['NPDES_ID']].append((r['SETTLEMENT_ENTERED_DATE'], r['ENF_TYPE_DESC'], r['AGENCY'], r['FED_PENALTY_ASSESSED_AMT'], r['STATE_LOCAL_PENALTY_AMT']))
out = []
for p in perm:
    caught = []
    for m0 in range(LO+6, HI+2, 3):
        yq = fyq(m0)
        if qstart(yq) != m0: continue
        h, hp = Q.get((p, yq)), Q.get((p, prevq(yq)))
        if h in ('E', 'X') and hp in ('N', 'V'):
            hs = [perm[p].get(m, 99) for m in range(m0-6, m0)]
            k = len(hs)-1
            while k >= 0 and hs[k] <= 1: k -= 1
            caught.append({'q': yq, 'warned': hs[-1] <= 1, 'lead': len(hs)-1-k, 'hs': hs, 'driver': driver[p].get(m0-1)})
    flags = [yq for (pp, yq), h in Q.items() if pp == p and h in ('E', 'X')]
    out.append({'npdes': p, 'name': names.get(p), 'info': info.get(p), 'new_flags': caught, 'n_flag_q': len(flags),
                'enf': [e for e in enf.get(p, []) if e[0][-4:] >= '2021'], 'last_mtf': perm[p].get(HI), 'months': len(perm[p])})
json.dump(out, open(OUT, 'w'), indent=0)
print(len(out), 'permits')
