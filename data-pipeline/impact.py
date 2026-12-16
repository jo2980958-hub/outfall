"""National figures from EPA's own files: how many permits EPA flags each quarter, and what follows.

Usage: python3 -I data-pipeline/impact.py <npdes_downloads.zip> <out.json>
Reads NPDES_QNCR_HISTORY.csv and NPDES_FORMAL_ENFORCEMENT_ACTIONS.csv straight from the zip.
"""
import csv, io, json, sys, zipfile, statistics, collections
from datetime import date

zp, out = sys.argv[1:3]
z = zipfile.ZipFile(zp)
names = {i.filename.upper(): i.filename for i in z.infolist()}

def rows(name):
    with z.open(names[name]) as f:
        yield from csv.DictReader(io.TextIOWrapper(f, encoding='latin-1', newline=''))

flagged = collections.defaultdict(set)   # quarter -> permits with E/X
coded = collections.defaultdict(set)     # quarter -> permits with any code
codes = {}
for r in rows('NPDES_QNCR_HISTORY.CSV'):
    q = r['YEARQTR']
    if q < '20231':
        continue
    p = r['NPDES_ID']
    h = (r['HLRNC'] or '').strip()
    codes[(p, q)] = h
    if h:
        coded[q].add(p)
    if h in ('E', 'X'):
        flagged[q].add(p)

def prevq(q):
    fy, n = int(q[:4]), int(q[4])
    return f'{fy - 1}4' if n == 1 else f'{fy}{n - 1}'

def qstart(q):
    fy, n = int(q[:4]), int(q[4])
    y, m = fy - 1, 10 + 3 * (n - 1)
    if m > 12:
        y, m = y + 1, m - 12
    return date(y, m, 1)

# new flags: E/X where the quarter before was not E/X
new = [(p, q) for (p, q), h in codes.items() if h in ('E', 'X') and codes.get((p, prevq(q)), '') not in ('E', 'X') and q >= '20232']

enf = collections.defaultdict(list)
for r in rows('NPDES_FORMAL_ENFORCEMENT_ACTIONS.CSV'):
    d = r['SETTLEMENT_ENTERED_DATE']
    try:
        m, dd, y = map(int, d.split('/'))
        when = date(y, m, dd)
    except Exception:
        continue
    pen = 0.0
    for k in ('FED_PENALTY_ASSESSED_AMT', 'STATE_LOCAL_PENALTY_AMT'):
        try:
            pen += float(r[k] or 0)
        except ValueError:
            pass
    enf[r['NPDES_ID']].append((when, pen))

# a formal action settled within 12 months of the start of a new flag's quarter (only quarters with 12 months of follow-up)
followed, penalties, eligible = 0, [], 0
cutoff = date(2025, 12, 13)
for p, q in new:
    start = qstart(q)
    if start > cutoff.replace(year=cutoff.year - 1):
        continue
    eligible += 1
    hits = [(w, pen) for w, pen in enf.get(p, []) if start <= w <= start.replace(year=start.year + 1)]
    if hits:
        followed += 1
        tot = sum(pen for _, pen in hits)
        if tot > 0:
            penalties.append(tot)

fy26 = ['20261', '20262', '20263', '20264']
res = {
    'source': 'EPA ECHO npdes_downloads.zip (NPDES_QNCR_HISTORY.csv, NPDES_FORMAL_ENFORCEMENT_ACTIONS.csv), files dated 2026-12-13',
    'flagged_per_quarter_fy2026': {q: len(flagged[q]) for q in fy26},
    'coded_per_quarter_fy2026': {q: len(coded[q]) for q in fy26},
    'distinct_flagged_fy2026': len(set().union(*(flagged[q] for q in fy26))),
    'new_flags_with_followup_window': eligible,
    'new_flags_followed_by_formal_action_12m': followed,
    'share_followed': round(followed / eligible, 3) if eligible else None,
    'median_penalty_when_any': statistics.median(penalties) if penalties else None,
    'actions_with_penalty': len(penalties),
}
json.dump(res, open(out, 'w'), indent=1)
print(json.dumps(res, indent=1))
