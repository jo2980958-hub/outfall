# Held-out evaluation protocol (frozen)

Frozen 2026-12-16, before any held-out state's DMR rows or QNCR codes were read. The commit
that adds this file is the freeze point; `git log -- eval/PROTOCOL.md` shows it. Nothing below
changes after that commit. If the engine changes later, the frozen numbers stay as the headline
and the new run is reported separately as v1.1.

## What is being tested

Outfall's engine reads a permit's monthly discharge reports (DMRs) against its limits and
applies EPA's Category I arithmetic (40 CFR 123.45 Appendix A): a monthly-average limit
exceeded in four or more months of a six-month period, or two or more months at or past
40% over (Group I pollutants) or 20% over (Group II). The test is whether that reading matches
the quarterly flag EPA itself publishes, and whether the engine's one-bad-month warning shows
up before EPA's new flags.

## States and years

- **Dev states:** Ohio (OH) and Pennsylvania (PA). All engine work and the day-1 spike used them.
- **Held-out states:** the five states ranked 10th to 14th by FY2025 permit-quarter count in
  EPA's national QNCR history, after removing OH and PA. The rule was written into
  plans/PLAN-discharge.md §5.3 on 2026-12-15. Checked against `NPDES_QNCR_HISTORY.csv` from
  the bundle in `MANIFEST.json` (distinct NPDES_ID + YEARQTR, YEARQTR 20251–20254, state = first
  two letters of NPDES_ID); only row counts were read for this, no codes:

  | Rank | State | FY2025 permit-quarters |
  |---:|---|---:|
  | 9 | FL | 13,284 |
  | **10** | **MO** | **11,025** |
  | **11** | **MI** | **10,868** |
  | **12** | **CA** | **10,116** |
  | **13** | **IL** | **9,471** |
  | **14** | **CO** | **9,469** |
  | 15 | AL | 9,142 |

  The rule gives **MO, MI, CA, IL, CO**, the same five the plan named. Full ranking:
  `results/heldout-ranking.json`.
- **Years:** federal fiscal years FY2023–FY2026 (October 2022 – September 2026).

## Data

Public EPA ECHO bulk files only; URLs and SHA-256 in `MANIFEST.json`.

- DMRs: `npdes_dmrs_fy2023.zip` … `npdes_dmrs_fy2026.zip`, sliced by the state letters at the
  start of EXTERNAL_PERMIT_NMBR (`data-pipeline/slice_dmrs.py`, one pass per zip for all five
  states) into `data/raw/<ST>/dmrs_fy<FY>_<ST>.csv.gz`.
- EPA's quarterly flag: `NPDES_QNCR_HISTORY.csv` in `npdes_downloads.zip`, rows whose NPDES_ID
  starts with the state letters (`data-pipeline/slice-heldout-qncr.py`) into
  `data/raw/<ST>/qncr_<ST>.csv.gz`. The dev states keep the QNCR files the spike scored against
  (hashes in `MANIFEST.json`).
- Reference tables: `eval/ref/REF_STATISTICAL_BASE.csv` (monthly-average flag `A`) and
  `eval/ref/REF_PARAMETER.csv` (pollutant group from SNC_FLAG), committed.

## Reading the rows (eval/read-echo.js)

A DMR row is used when LIMIT_TYPE_CODE is `ENF`, both DMR_VALUE_STANDARD_UNITS and
LIMIT_VALUE_STANDARD_UNITS parse as numbers, NODI_CODE is empty and the limit qualifier is one of
`<=`, `=`, `<`, `>=`, `>`. A series is one permit / outfall / parameter / monitoring location /
statistical base; each reading is compared with the limit in force on that row. Several values in
one month keep the worst (over beats within, then the larger percent over). Months outside
October 2022 – September 2026 are dropped. A zero limit has no percent: a breach of it counts as
far over.

## Headline metric 1: permit-quarter agreement (eval/agreement.js)

- **Ours:** a fiscal quarter is flagged when any monthly-average breach in it sits in a
  six-month window that meets the arithmetic (four breaches, or two far-over breaches including
  this one).
- **Population:** permit-quarters with at least one reading on any limit, starting six months or
  more after October 2022 (FY2023 Q3 – FY2026 Q4).
- **EPA:** QNCR HLRNC `E` or `X` is a flag; `N` or `V` is not; any other code, or no QNCR row,
  leaves the quarter out.
- **Reported:** n, Cohen's κ, precision, recall, % agreement and the "never flagged" baseline,
  per state and per fiscal year.

## Headline metric 2: lead time (eval/lead-time.js)

- **Warning:** at the end of a month, using only data up to that month, some monthly-average limit
  on the permit is one bad month or less from meeting the arithmetic.
- **Tracked permit-quarter:** the permit has a monthly-average limit; EPA's code for the quarter
  and for the quarter before are both present and not blank or `U`; the quarter before is not
  `E`/`X`; neither code is `D`, `S`, `T`, `P`, `Q` or `R`.
- **New EPA flag:** a tracked quarter coded `E`/`X`.
- **Warned:** the warning was showing at the end of the month before the quarter began. **Lead:**
  how many consecutive months it had been showing by then (looking back at most six months).
- **False warning:** a warning before a tracked quarter EPA did not flag.
- **Quarters:** every quarter from FY2023 Q3 to FY2026 Q4 (complete quarters with six months of
  data before them).
- **Reported:** share of new flags warned, median and mean lead, lead distribution, warning
  precision and its ratio to the base rate, false warnings per 100 tracked permit-quarters.

## Secondary: single values against EPA's E90 code

Every usable ENF row: ours = the value breaks its limit; EPA = VIOLATION_CODE `E90`. E90 rows with
no number, no limit or a NODI code count as EPA-only. Precision and recall.

## Pooling across the five held-out states (eval/pool.js)

Confusion counts and lead-time counts are summed over the states and every rate is recomputed
from the sums. The pooled median lead is the median over every warned flag's lead.

## Disagreements (eval/misses.js → MISSES.md)

Every held-out permit-quarter in the agreement population where we and EPA disagree, with the
first class that fits, in this order.

EPA flagged, we did not:
1. our window met the rule the quarter before and had closed;
2. EPA flagged the quarter before (EPA's flag persists until resolved);
3. a monthly-average breach in the quarter, but no qualifying window;
4. breaches only on non-monthly-average limits (daily maximum and others);
5. no reported value over any limit in the quarter.

We flagged, EPA did not:
1. EPA flags the permit the next quarter;
2. EPA flagged the quarter before and cleared this one;
3. no EPA flag in the quarter before or after.

## Implementation checks done before the freeze

- `eval/parity.js` against the Python oracle `data-pipeline/s1_multiyear.py` (run unchanged by
  `data-pipeline/oracle-dump.py`) on every OH and PA permit-month and permit-quarter, FY2023–FY2026:
  identical (`results/parity.json`).
- `npm run eval -- --state OH` and `--state PA` reproduce SPIKES.md S1 to the last digit
  (κ 0.722 / 0.763; 70.0% / 62.7% warned; median lead 1 / 2; 15.4 / 12.1 false per 100).
- The held-out harness (`eval/run-heldout.js`) was dry-run on OH and PA only.

## Frozen code

Engine files at the freeze (SHA-256):

| File | SHA-256 |
|---|---|
| engine/calendar.js | 0b7fac654fbd24ac836f371c9c5bb83f978b2679e3a4126e6fe0995e89bd6efa |
| engine/limits.js | 79593cf09435dd3445c945304dd2465725bc30976a6acae2dd52b1d9939ab8b8 |
| engine/window.js | baef6dfa265bcda6fd44fddfcd7efb14bfe6915aaae4ea5cbdc6f8633fb28450 |
| engine/permit.js | 60303999b7cb86b63f1bc2e9a3de3f6f3f612027370977811b12b2db982eeec9 |

The eval code is the eval/ folder at the freeze commit.

## The run

One run, after the freeze commit: slice the five states, then

```
node eval/run-heldout.js            # writes results/<ST>.json, results/metrics.json, MISSES.md
```

and as an implementation check (not a tuning step) the oracle parity on the held-out states.
Per state, `npm run eval -- --state MO` rebuilds the same numbers from the slices.
