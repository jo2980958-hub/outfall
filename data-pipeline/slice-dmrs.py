# Slice several states' DMR rows from one ECHO national npdes_dmrs_fyYYYY.zip in a single pass.
# Usage: python3 -I slice-dmrs.py <zip> <outroot> <FY> ST [ST...]  -> <outroot>/<ST>/dmrs_fy<FY>_<ST>.csv.gz
import zipfile, sys, io, gzip, os, time
zp, root, fy, *states = sys.argv[1:]
t0 = time.time(); z = zipfile.ZipFile(zp)
outs = {}
for st in states:
    os.makedirs(f'{root}/{st}', exist_ok=True)
    outs['"' + st] = gzip.open(f'{root}/{st}/dmrs_fy{fy}_{st}.csv.gz', 'wt', compresslevel=4)
n = dict.fromkeys(outs, 0)
with z.open(z.infolist()[0]) as f:
    t = io.TextIOWrapper(f, encoding='latin-1', newline='')
    head = t.readline()
    for g in outs.values(): g.write(head)
    for line in t:
        a = line.find(',')
        k = line[a+1:a+4]
        g = outs.get(k)
        if g: g.write(line); n[k] += 1
for g in outs.values(): g.close()
print(fy, {k[1:]: v for k, v in n.items()}, f'{time.time()-t0:.0f}s')
