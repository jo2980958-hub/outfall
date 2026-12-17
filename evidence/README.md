# Evidence

What each claim in the write-up rests on, beyond the code and tests. All runs were on one-atlas-wyjp.

| Claim | Evidence |
|---|---|
| The judge path works on the production install: track Spring Creek, add the September report (count 1 → 0), Jira refuses the sign-off until causes and the 24-hour record are in, sign-off writes the Confluence packet | `production-path.md` (2026-12-16/17) |
| Every resolver, the sign-off guard and the error paths work on a live Jira site (non-admin permissions, bad rows, re-import refused, causes need notes, 24-hour records, packet, audit chain, JQL, owned custom fields) | `live-check.txt`: `node devtools/live-check.mjs` against the development install, 2026-12-16: 63 of 63 passed |
| The Rovo permit clerk answers from the engine | `rovo-clerk.md`: live Rovo chat transcript on the production install |
| The Jira Automation action runs | `admin-enabled-2026-12-17.md` and `automation-production.png`: a manual rule on the production site ran "Outfall: refresh months to EPA flag" on Spring Creek's outfall item, status Success |
| The Teamwork Graph connector indexes every permit | `admin-enabled-2026-12-17.md` and `graph-connector-production.png`: 300 objects indexed; `rovo-search-graph.png`: a Rovo search answer about Spring Creek |
| The MCP tools are switched on | `admin-enabled-2026-12-17.md`: "Expose tools to MCP-compatible apps" enabled for Outfall on the production site |
