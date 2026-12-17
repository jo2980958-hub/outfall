# Admin settings turned on, 2026-12-17 (approved by the site owner)

- Atlassian Administration → one-atlas-wyjp → Connected apps → Outfall → **Expose tools to MCP-compatible apps: Enabled** (04:47 GMT).
- Atlassian Administration → Connectors → **Outfall EPA permits by Outfall connected** (04:48 GMT, added by Janet Osei, name
  "Outfall EPA permits"). At 05:16 GMT the connector page showed **300 indexed objects** (every permit). Screenshot: `graph-connector-production.png`.
- Rovo search on one-atlas-wyjp, query "Spring Creek months to EPA's six-month count" (05:17 GMT): the answer reads "The University Area Joint Authority Spring Creek STP (PA0026239) met the EPA's six-month count as of September 2026", citing the connector's object (EPA Detailed Facility Report link) and Outfall's Confluence packets. Screenshot: `rovo-search-graph.png`.
- Jira Automation: the action "Outfall: refresh months to EPA flag" needs its work item key. 2.8.0 adds a settings form that fills
  `{{issue.key}}` and reads inputs the way Automation nests them.
