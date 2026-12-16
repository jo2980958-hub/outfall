# Evidence

What each claim in the write-up rests on, beyond the code and tests.

| Claim | Evidence | Status |
|---|---|---|
| Every resolver, the sign-off guard and the error paths work on a live Jira site (permissions with a non-admin user, bad rows, re-import refused, causes need notes, 24-hour records, packet to Confluence, audit chain, JQL, owned custom fields) | live-check.txt: `node devtools/live-check.mjs` against the development install on one-atlas-wyjp, 2026-12-16: 63 of 63 passed | proven |
| Rovo permit clerk answers from the engine and won't suggest a blocked sign-off | rovo-clerk.md (browser transcript) | pending browser |
| Board and open permit update live (Forge Realtime) when a report is added in another tab | realtime.md | pending browser |
| Jira Automation rule runs the Outfall action | automation.md | pending browser |
| Teamwork Graph connector results in Rovo search | graph.md | pending browser (org admin) |
| MCP tools reachable from an outside client | mcp.md | pending browser (site admin) |
