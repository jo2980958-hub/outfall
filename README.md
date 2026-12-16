# Outfall

Outfall tells a wastewater plant how many bad months stand between it and EPA's flag. On five states it never saw, its reading matched EPA's own quarterly flags with Cohen's kappa 0.75, and it was already warning before 71% of EPA's new flags.

## Who it's for

- **The compliance lead at a permitted plant**, municipal or industrial, who signs the monthly discharge report. One month's lab sheet can look fine while the six-month window EPA counts is one result away from the flag. Outfall shows that window on every limit, every month.
- **Environmental consultants** running reports for several permittees: one Jira project per client permit, one board across all of them, sorted by months to EPA's flag.
- **Corporate environmental teams** who need to know which sites are one bad month away before the quarter closes.
- **Operators and lab analysts** who add the month's results and raise the 24-hour report when a daily maximum breaks.

About 46,000 facilities hold individual NPDES permits. EPA's flag (significant noncompliance, 40 CFR 123.45) is arithmetic: a monthly-average limit broken in any four months of six, or broken by 40% (20% for some pollutants) in any two months of six. From 21 December 2026 EPA must publish these results online every quarter. A civil penalty can reach $68,445 per day per violation.

## Quick start

In Jira, open **Apps → Outfall**. On a new site the page loads EPA's records for 300 permits in about 15 seconds, the casebook permits first, so the first screen is usable in two or three.

1. **Strip.** Lancaster's wastewater plant at the end of September 2025: one more month far over the limit on chlorine and EPA flags it. Press **Play the months**. EPA flagged the plant for October–December 2025; Outfall had shown one month to go for the three months before.
2. **Against EPA.** Agreement, precision, recall and warning lead time on seven states, five of them never seen while building.
3. **Board.** Every permit, worst first.
4. **Track in Jira.** On the strip, pick `PA0026239 · Univ Area Joint Auth Spring Creek STP`, open the 24-hour list and tick fecal coliform, then **Track in Jira**. Outfall creates the project, an outfall work item and the sign-off guard on the workflow.
5. **Add the Sep 2026 report.** Months to EPA flag drops from 1 to 0. Outfall opens the monthly report to sign off, one investigation per pollutant over its limit, and a 24-hour report for the fecal coliform maximum.
6. **Sign off.** Move the monthly report to Done: Jira refuses and names the open 24-hour report and the investigations with no cause. Record causes in the Outfall panel, close the 24-hour report, sign off. Outfall writes the certification packet to Confluence (when installed there) and keeps it downloadable from the panel.

JQL: `issue in outfallsNearFlag(1)`, or `monthsToFlag <= 1`. The Rovo agent **Outfall permit clerk** and the MCP server expose six read-only actions on the same engine; Jira Automation gets one action.

### Developers

```
npm install
npm test              # node:test: engine, evaluation, every bundled permit, features (1,801 tests)
npm run e2e           # Playwright + axe on every screen, 3 widths x 2 themes (Python harness starts the UI)
npm run ui:dev -- --mode mock   # the Custom UI outside Jira, on the bundled snapshot
npm run ui:build && forge deploy
```

Node 24, Forge CLI 16.

## Data

All of it is EPA's, from the ECHO bulk downloads (files dated 13 December 2026); nothing is generated or edited.

- **Monthly reports:** `npdes_dmrs_fy2023.zip` to `npdes_dmrs_fy2026.zip` (one national CSV per fiscal year, every reported value with its limit, qualifier, no-data code and EPA's violation code).
- **EPA's quarterly flag:** `NPDES_QNCR_HISTORY.csv` in `npdes_downloads.zip`, one code per permit per fiscal quarter (E and X are the effluent flag).
- **Permits, facilities and formal enforcement:** the same bundle.
- **Pollutant groups:** EPA's `REF_PARAMETER` table (SNC_FLAG).

The app ships a snapshot of 300 permits (Ohio and Pennsylvania majors with at least one month over a monthly-average limit since October 2022, in SHA-1 order of the permit id, plus the casebook permits) through August 2026, and each permit's September 2026 report as the next report to add. Outfall makes no calls outside Atlassian. `data-pipeline/build-bundle.py` rebuilds the snapshot from the public files.

## Method

- **Rules as data.** `rules/*.json` hold the CFR text Outfall applies (123.45 Appendix A, 122.41(l)(6), 122.22(d)), each with a SHA-256 that the tests check.
- **One engine.** `engine/` (plain JavaScript, no I/O) computes, for every monthly-average limit, the six-month window and the bad months still needed to meet EPA's arithmetic. The strip, the board, the work-item fields, the JQL function, the sign-off guard, the packet, the Rovo and MCP actions and the evaluation all call it. In the browser it runs on the same permit rows the server stores.
- **Parity.** The engine matches the Python reading written on day one (`data-pipeline/s1-multiyear.py`) on every permit-month and permit-quarter of Ohio and Pennsylvania, FY2023–FY2026 (`eval/results/parity.json`).
- **Held-out test.** The protocol (`eval/PROTOCOL.md`) was committed before any held-out data was read. The five states are the 10th to 14th by FY2025 permit-quarters after Ohio and Pennsylvania: Missouri, Michigan, California, Illinois, Colorado. One run.

| | Permit-quarters | Kappa | Precision | Recall | New EPA flags warned | Median lead | False warnings per 100 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Five unseen states | 32,334 | 0.75 | 0.78 | 0.82 | 71% | 1 month | 10.8 |
| Missouri | 11,269 | 0.80 | 0.77 | 0.96 | 90% | 1 | 18.5 |
| Michigan | 6,277 | 0.58 | 0.63 | 0.58 | 38% | 1 | 4.5 |
| California | 1,774 | 0.66 | 0.82 | 0.63 | 46% | 1 | 13.7 |
| Illinois | 8,599 | 0.73 | 0.83 | 0.73 | 58% | 1 | 8.2 |
| Colorado | 4,415 | 0.67 | 0.78 | 0.74 | 55% | 1 | 11.3 |
| Ohio (built on) | 13,057 | 0.72 | 0.75 | 0.79 | 70% | 1 | 15.4 |
| Pennsylvania (built on) | 15,664 | 0.76 | 0.76 | 0.84 | 63% | 2 | 12.1 |

A warning means one bad month or less from the arithmetic at the end of the month before the quarter begins. A quarter that starts with a warning is 4.5 times as likely to be flagged by EPA as the average quarter. Where the two readings differ, `eval/MISSES.md` files every case under a cause fixed before the run. The largest: EPA keeps a flag on from the previous quarter (49% of the flags Outfall missed). `npm run eval -- --state MO` rebuilds any state's numbers from the public files listed with their hashes in `eval/MANIFEST.json`.

## Licence

Apache-2.0. EPA data is a work of the US federal government.
