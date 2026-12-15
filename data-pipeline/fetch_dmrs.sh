#!/usr/bin/env bash
# Parallel range download of ECHO national DMR zips. Usage: fetch_dmrs.sh <outdir> <fy> [<fy>...]
set -euo pipefail
OUT=$1; shift
for FY in "$@"; do
  URL=https://echo.epa.gov/files/echodownloads/npdes_dmrs_fy$FY.zip
  DST=$OUT/npdes_dmrs_fy$FY.zip
  [ -s "$DST" ] && { echo "have $DST"; continue; }
  SIZE=$(curl -sI "$URL" | awk 'tolower($1)=="content-length:"{print $2}' | tr -d '\r')
  N=12; CH=$(( (SIZE + N - 1) / N )); PD=$OUT/parts_fy$FY; mkdir -p "$PD"
  pids=()
  for i in $(seq 0 $((N-1))); do
    S=$((i*CH)); E=$(( S+CH-1 )); [ $E -ge $SIZE ] && E=$((SIZE-1))
    F="$PD/p$(printf %02d $i)"; LEN=$((E-S+1))
    # resumable: append the missing tail; abort a stalled transfer (<50 kB/s for 30 s) and retry
    ( for t in $(seq 1 40); do HAVE=$(stat -c %s "$F" 2>/dev/null || echo 0); [ "$HAVE" -ge "$LEN" ] && break
        curl -sf --speed-limit 50000 --speed-time 30 -r $((S+HAVE))-$E "$URL" >> "$F" || sleep 3; done ) &
    pids+=($!)
  done
  for p in "${pids[@]}"; do wait $p; done
  cat "$PD"/p00 "$PD"/p01 "$PD"/p02 "$PD"/p03 "$PD"/p04 "$PD"/p05 "$PD"/p06 "$PD"/p07 "$PD"/p08 "$PD"/p09 "$PD"/p10 "$PD"/p11 > "$DST.tmp"
  GOT=$(stat -c %s "$DST.tmp"); [ "$GOT" = "$SIZE" ] || { echo "size mismatch $FY $GOT $SIZE"; exit 1; }
  mv "$DST.tmp" "$DST"; echo "done $FY $SIZE $(date +%T)"
done
