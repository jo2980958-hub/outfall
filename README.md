# Outfall

Outfall shows wastewater plants how many bad months they are from an EPA flag, and what next month's results must stay under. It ships 300 real Ohio and Pennsylvania permits. Run on five states held out by a rule fixed in advance, it flagged 82% of the quarters EPA flagged (58% to 96% by state).

## Install

**[Install Outfall](https://developer.atlassian.com/console/install/34b7023c-0ed6-4444-9918-2e189df584c1?signature=AYABeBEwoRMZ3zkV5WIZPTOZyMEAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB5kZ3H78kTshKh3nnGYxVSAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDIJWsx3287YfF%2FdSEgIBEIA7PBG0bGHHZREwpx%2B1zEfyJr7oeMVBd0yHaukD92HcOOJXGc2Hed%2BZgM344%2Bmq5B5ZUxlb0OosQtBUq34AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEW%2FMtI4mBfok9sJ4Qqs8%2BPAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMbCto1CWkJGXcNeakAgEQgDvZepmsEvn4kX39%2BuWVVsB8RYVm1Sq%2BCK1CYjaPjHIBGB0LIYes8SLb6O77Na7AMeSy1LbjRatyRTsEPgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAaDSzGCvRoYOfAij2FwkTMsAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxtcgxI1XTgRJm%2BtOICARCAO%2BA4xrIfekf2HM9y45XgvNo5uk%2Fkj%2BiY4shPZgD33TXQ%2FR99zD4V1aVZuKBiEeE2tgvJMkevTjOXzaZIAgAAAAAMAAAQAAAAAAAAAAAAAAAAAP7KLnF84fYRARUJIvpDuEv%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKzxGvZMHbyXyTijd%2B%2F0QMcjWYygjvcatIUu66%2FxHm%2B2Pk8FvGNLj9RY9Y5Fq8rxEPYpHZ2zCucAW7mM9sfgcuOPUs%3D&product=jira&product=confluence)** as a Jira site administrator, in Jira (required) and Confluence (optional, for certification packets). The judge path is in the Devpost testing instructions and below. Demo data: EPA's records run through August 2026; for 298 of the 300 permits the real September 2026 report is held back so you can add it (a replay of real data, not a live feed).

## Who it's for

- **The compliance lead at a permitted plant**, municipal or industrial, who signs the monthly discharge report. One month's lab sheet can look fine while the six-month window EPA counts is one result away from the flag. Outfall shows that window on every limit, every month.
- **Environmental consultants** running reports for several permittees: one Jira project per client permit, one board across all of them, sorted by months to EPA's flag.
- **Corporate environmental teams** who need to know which sites are one bad month away before the quarter closes.
- **Operators and lab analysts** who add the month's results and raise the 24-hour report when a daily maximum breaks.

EPA's flag (significant noncompliance, 40 CFR 123.45) follows a count: a monthly-average limit broken in any four months of six, or broken by 40% (20% for some pollutants) in any two months of six. EPA publishes its quarterly noncompliance reports online. In fiscal 2026 EPA flagged 5,339 permits. Of new flags old enough to have a full year of follow-up in EPA's files (7,632, raised up to late 2024), 13% were followed by formal enforcement within a year (median penalty $7,500 where one was set).

## Quick start

In Jira, open **Apps → Outfall**. On a new site the page loads EPA's records for 300 permits once, in about 15 to 30 seconds.

1. The first screen says how many permits are close to an EPA flag, worst first, with one permit open beside the list: where it stands, next month's ceiling, the last six months of every monthly limit, and its history against EPA's quarterly codes.
2. **How accurate is this?** shows how Outfall's reading compared with EPA's own flags on seven states, five of them never seen while building.
3. **Try it on a real plant** opens Spring Creek (PA0026239). **Track in Jira** creates a project, an outfall work item and the sign-off check on the workflow.
4. **Add the Sep 2026 report**: months to EPA's count drops from 1 to 0, and Outfall opens the monthly report, an investigation per pollutant over its limit, and a 24-hour report on file for fecal coliform.
5. Move the monthly report to Done: refused. In its Outfall panel give each investigation a cause and a note, fill the 24-hour record, close the 24-hour report, and sign off. Outfall writes the certification packet to Confluence (when installed there) and keeps it downloadable.

JQL: `issue in outfallsNearFlag(1)`, or `monthsToFlag <= 1`. The Rovo agent **Outfall permit clerk** and the MCP server expose seven read-only actions on the same engine; Jira Automation gets one action.

### Developers

```
npm install
npm test              # node:test: engine, evaluation, every bundled permit, features (1,932 tests)
npm run e2e           # Playwright + axe on every screen, 4 widths x 2 themes, on a stand-in for Jira (Python harness)
python3 devtools/enable-dev-trigger.py && forge deploy -e development   # development only
node devtools/live-check.mjs <dev web trigger URL> <admin id> <member id>   # every resolver and error path on a live site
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

The app ships a snapshot of 300 permits (Ohio and Pennsylvania majors with at least one month over a monthly-average limit since October 2022, in SHA-1 order of the permit id, plus the casebook permits) through August 2026, and the September 2026 report of 298 of them as the next report to add. Outfall makes no calls outside Atlassian. `data-pipeline/build-bundle.py` rebuilds the snapshot from the public files. A permit limit can have a concentration form (mg/L) and a load form (kg/d). The month-by-month history keeps the value EPA's comparison counts (the worst), so a series can switch unit between months; every value a report carries is kept with its own unit, and each is read against the limit in that unit.

## Method

- **Rules as data.** `rules/*.json` hold the CFR text Outfall applies (123.45 Appendix A, 122.41(l)(6), 122.22(d)), each with a SHA-256 that the tests check.
- **One engine.** `engine/` (plain JavaScript, no I/O) computes, for every monthly-average limit, the six-month window and the bad months still needed to meet EPA's arithmetic. The strip, the board, the work-item fields, the JQL function, the sign-off guard, the packet, the Rovo and MCP actions and the evaluation all call it. In the browser it runs on the same permit rows the server stores.
- **Parity.** The engine matches our Python prototype (`data-pipeline/s1-multiyear.py`) on every permit-month and permit-quarter of Ohio and Pennsylvania, FY2023–FY2026 (`eval/results/parity.json`).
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

A warning means one bad month or less from the count at the end of the month before the quarter begins. About one warning in three (32%) was followed by an EPA flag the next quarter, 4.5 times the base rate. Without Missouri, which has half the new flags, 53% of new flags were warned. Where the two readings differ, `eval/MISSES.md` files every case under a cause fixed before the run. The largest: EPA keeps a flag on from the previous quarter (48.5% of the flags Outfall missed). `npm run eval -- --state MO` rebuilds any state's numbers from the public files listed with their hashes in `eval/MANIFEST.json`.

## Licence

Apache-2.0. EPA data is a work of the US federal government.
