# Cut per-state QNCR history, permits and formal enforcement out of ECHO's npdes_downloads.zip.
# Usage: python3 -I slice-national.py <npdes_downloads.zip> <outroot> ST [ST...]
#   -> <outroot>/<ST>/{qncr,permits,enforcement}_<ST>.csv.gz
import zipfile, sys, io, gzip, os, csv
zp, root, *states = sys.argv[1:]
z = zipfile.ZipFile(zp)
names = {i.filename.upper(): i.filename for i in z.infolist()}
want = {'qncr': 'NPDES_QNCR_HISTORY.CSV', 'permits': 'ICIS_PERMITS.CSV', 'enforcement': 'NPDES_FORMAL_ENFORCEMENT_ACTIONS.CSV', 'facilities': 'ICIS_FACILITIES.CSV'}
only = set(os.environ.get('ONLY', '').split(',')) - {''}
for kind, fname in want.items():
    if only and kind not in only: continue
    src = names.get(fname)
    if not src:
        print('missing', fname, 'in', sorted(names)); continue
    outs = {}
    for st in states:
        os.makedirs(f'{root}/{st}', exist_ok=True)
        outs[st] = gzip.open(f'{root}/{st}/{kind}_{st}.csv.gz', 'wt', encoding='latin-1', newline='')
    with z.open(src) as f:
        r = csv.reader(io.TextIOWrapper(f, encoding='latin-1', newline=''))
        head = r.__next__()
        col = head.index('EXTERNAL_PERMIT_NMBR') if 'EXTERNAL_PERMIT_NMBR' in head else head.index('NPDES_ID')
        ws = {st: csv.writer(g) for st, g in outs.items()}
        for w in ws.values(): w.writerow(head)
        n = dict.fromkeys(states, 0)
        for row in r:
            st = row[col][:2]
            if st in ws: ws[st].writerow(row); n[st] += 1
    for g in outs.values(): g.close()
    print(kind, n)
