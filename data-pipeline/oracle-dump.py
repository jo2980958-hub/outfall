# Run the frozen oracle (s1_multiyear.py) unchanged and dump its per-permit internals for the
# JavaScript parity check: months-to-flag at the end of every permit-month, and every
# permit-quarter with a reading (flagged or not).
# Usage: python3 -I oracle-dump.py <rawroot> <qncr.csv.gz> <refdir> <ST> <FY,FY,...> <out.tsv.gz> <summary.json>
import sys, os, io, gzip, json, runpy, contextlib
RAW, QF, REF, ST, FYS, OUT, SUMMARY = sys.argv[1:8]
oracle = os.path.join(os.path.dirname(os.path.abspath(__file__)), 's1_multiyear.py')
sys.argv = [oracle, RAW, QF, REF, ST, FYS]
buf = io.StringIO()
with contextlib.redirect_stdout(buf):
    g = runpy.run_path(oracle, run_name='__main__')
open(SUMMARY, 'w').write(buf.getvalue())
perm, ourq, haveq, permits = g['perm'], g['ourq'], g['haveq'], g['permits']
n_m = n_q = 0
with gzip.open(OUT, 'wt') as f:
    for p in sorted(permits):
        f.write(f'P\t{p}\n')
    for p in sorted(perm):
        for m in sorted(perm[p]):
            f.write(f'M\t{p}\t{m}\t{perm[p][m]}\n'); n_m += 1
    for p, yq in sorted(haveq | ourq):
        f.write(f'Q\t{p}\t{yq}\t{int((p, yq) in ourq)}\n'); n_q += 1
print(ST, 'permits', len(permits), 'permit-months', n_m, 'permit-quarters', n_q, file=sys.stderr)
