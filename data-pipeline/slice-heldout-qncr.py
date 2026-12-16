# Slice EPA's quarterly compliance history (NPDES_QNCR_HISTORY.csv inside ECHO's
# npdes_downloads.zip) for some states, by the first two letters of NPDES_ID.
# Usage: python3 -I slice-heldout-qncr.py <npdes_downloads.zip> <outroot> ST [ST...]
#   -> <outroot>/<ST>/qncr_<ST>.csv.gz
import zipfile, io, csv, gzip, os, sys
zp, root, *states = sys.argv[1:]
outs = {}
for st in states:
    os.makedirs(f'{root}/{st}', exist_ok=True)
    outs[st] = csv.writer(gzip.open(f'{root}/{st}/qncr_{st}.csv.gz', 'wt', newline=''))
n = dict.fromkeys(states, 0)
with zipfile.ZipFile(zp).open('NPDES_QNCR_HISTORY.csv') as f:
    r = csv.reader(io.TextIOWrapper(f, encoding='latin-1', newline=''))
    head = next(r)
    for w in outs.values(): w.writerow(head)
    i = head.index('NPDES_ID')
    for row in r:
        w = outs.get(row[i][:2])
        if w: w.writerow(row); n[row[i][:2]] += 1
print(n)
