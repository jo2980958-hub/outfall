# S1: re-run the frozen spike engine (research/epa/spike/snc2.py permit-quarter test + research/epa/leadtime/leadtime.py)
# on FY2023-FY2026 DMR slices, so six-month windows carry in across fiscal years. Rules are unchanged from the spike.
# Usage: python3 -I s1-multiyear.py <rawroot> <qncr.csv.gz> <refdir> <ST> <FY,FY,...>
import csv, gzip, sys, collections, statistics, json
ROOT, QF, REF, ST, FYS = sys.argv[1:6]; FYS = FYS.split(',')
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
series = collections.defaultdict(dict); rows = 0
for fy in FYS:
    for r in csv.DictReader(gzip.open(f'{ROOT}/{ST}/dmrs_fy{fy}_{ST}.csv.gz', 'rt')):
        rows += 1
        if r['LIMIT_TYPE_CODE'] != 'ENF': continue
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
        m = mi(r['MONITORING_PERIOD_END_DATE']); cur = (ex, pct); prev = series[key].get(m)
        if prev is None or cur > prev: series[key][m] = cur
# keep months inside the fiscal years loaded (a few stray period-end dates fall outside)
lo_m = qstart(f'{FYS[0]}1'); hi_m = qstart(f'{FYS[-1]}4') + 2
for s in series.values():
    for m in [m for m in s if m < lo_m or m > hi_m]: del s[m]
LO, HI = lo_m, hi_m
Q = {}
for r in csv.DictReader(gzip.open(QF, 'rt')): Q[(r['NPDES_ID'], r['YEARQTR'])] = r['HLRNC']
out = {'state': ST, 'fys': FYS, 'dmr_rows': rows}

def ours(s, g, m):  # frozen regulation reading (snc2.py, variant 'reg')
    trc = {'1': 40.0, '2': 20.0}.get(g); w = s.get(m)
    if not (w and w[0]): return False
    for end in range(m, m+6):
        win = [s.get(k) for k in range(end-5, end+1)]
        vm = sum(1 for x in win if x and x[0])
        tm = sum(1 for x in win if x and x[0] and trc is not None and x[1] >= trc)
        if vm >= 4: return True
        if trc is not None and tm >= 2 and w[1] >= trc: return True
    return False

# ---------- permit-quarter agreement (monthly-average limits, as the headline) ----------
ourq = set(); haveq = set()
for (p, f, par, loc, sb), s in series.items():
    for m, w in s.items():
        haveq.add((p, fyq(m)))
        if stat.get(sb) != 'A': continue
        if w[0] and ours(s, grp.get(par, ''), m): ourq.add((p, fyq(m)))
def score(keys):
    cm = collections.Counter()
    for k in keys:
        h = Q.get(k, '?')
        if h in ('E', 'X'): cm[(True, k in ourq)] += 1
        elif h in ('N', 'V'): cm[(False, k in ourq)] += 1
    tp, fn, fp, tn = cm[(True, True)], cm[(True, False)], cm[(False, True)], cm[(False, False)]; n = tp+fn+fp+tn
    if not n: return {'n': 0}
    po = (tp+tn)/n; pe = ((tp+fn)*(tp+fp)+(tn+fp)*(tn+fn))/n/n
    return dict(n=n, tp=tp, fn=fn, fp=fp, tn=tn, agree=round(po, 3), never_flagged=round((fp+tn)/n, 3),
                precision=round(tp/max(1, tp+fp), 3), recall=round(tp/max(1, tp+fn), 3), kappa=round((po-pe)/(1-pe), 3))
lb6 = {k for k in haveq if qstart(k[1]) >= LO + 6}
out['pq_all'] = score(haveq)
out['pq_lookback6'] = score(lb6)
for fy in FYS: out[f'pq_fy{fy}'] = score({k for k in lb6 if k[1].startswith(fy)})
# misses on FY lookback set: did we flag the previous quarter? (persistence of EPA's flag)
fn_prev = collections.Counter()
for k in lb6:
    if Q.get(k) in ('E', 'X') and k not in ourq:
        fn_prev['we_flagged_prev_q' if (k[0], prevq(k[1])) in ourq else ('epa_flagged_prev_q' if Q.get((k[0], prevq(k[1]))) in ('E', 'X') else 'neither')] += 1
out['fn_causes_lookback6'] = dict(fn_prev)

# ---------- lead time (frozen leadtime.py definitions) ----------
def months_to_flag(s, g, m):
    trc = {'1': 40.0, '2': 20.0}.get(g); best = 99
    for end in range(m, m+6):
        past = [s.get(k) for k in range(end-5, m+1)]; fut = end-m
        vm = sum(1 for x in past if x and x[0]); need = max(0, 4-vm)
        if need <= fut or (fut == 0 and need == 0): best = min(best, need)
        if trc is not None:
            tm = sum(1 for x in past if x and x[0] and x[1] >= trc); need = max(0, 2-tm)
            if need <= fut or (fut == 0 and need == 0): best = min(best, need)
    return best
perm = collections.defaultdict(dict); permits = set()
for (p, f, par, loc, sb), s in series.items():
    if stat.get(sb) != 'A': continue
    permits.add(p); g = grp.get(par, '')
    for m in range(LO, HI+1):
        if any(k in s for k in range(m-5, m+1)):
            h = months_to_flag(s, g, m)
            if h < perm[p].get(m, 99): perm[p][m] = h
EVALQ = sorted({fyq(m) for m in range(LO, HI+2) if qstart(fyq(m)) >= LO+6})  # includes the quarter right after the last data month, as leadtime.py did
NEXTQ = fyq(HI+1)
def lead(quarters):
    leads = []; caught = entries = fw = warned = tracked = 0
    for p in permits:
        for yq in quarters:
            h = Q.get((p, yq)); hp = Q.get((p, prevq(yq)))
            if h in (None, ' ', 'U') or hp in (None, ' ', 'U'): continue
            if hp in ('E', 'X'): continue
            if hp in ('D', 'S', 'T', 'P', 'Q', 'R') or h in ('D', 'S', 'T', 'P', 'Q', 'R'): continue
            tracked += 1
            q0 = qstart(yq); hs = [perm[p].get(m, 99) for m in range(q0-6, q0)]
            warn = hs[-1] <= 1; new = h in ('E', 'X')
            if warn: warned += 1
            if new:
                entries += 1
                if warn:
                    caught += 1; k = len(hs)-1
                    while k >= 0 and hs[k] <= 1: k -= 1
                    leads.append(len(hs)-1-k)
            elif warn: fw += 1
    return dict(quarters=quarters, tracked=tracked, new_flags=entries, base_rate=round(entries/max(1, tracked), 3),
                warned_before=caught, share_warned=round(caught/max(1, entries), 3),
                median_lead=statistics.median(leads) if leads else None, mean_lead=round(statistics.mean(leads), 2) if leads else None,
                lead_dist=sorted(collections.Counter(leads).items()), warnings=warned,
                warning_precision=round(caught/max(1, warned), 3), false_warnings=fw, false_per_100=round(100*fw/max(1, tracked), 1))
out['lead_all_complete_quarters'] = lead([q for q in EVALQ if q != NEXTQ or len(FYS) == 1])
out['lead_next_quarter_only'] = lead([NEXTQ])
out['lead_rev2_window'] = lead([q for q in EVALQ if q in ('20253', '20254', '20261')])
for fy in FYS: out[f'lead_fy{fy}'] = lead([q for q in EVALQ if q.startswith(fy)])
print(json.dumps(out, indent=1))
