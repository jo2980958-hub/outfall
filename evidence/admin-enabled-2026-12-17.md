# Admin settings turned on, 2026-12-17 (approved by the site owner)

- Atlassian Administration → one-atlas-wyjp → Connected apps → Outfall → **Expose tools to MCP-compatible apps: Enabled** (04:47 GMT).
- Atlassian Administration → Connectors → **Outfall EPA permits by Outfall connected** (04:48 GMT, added by Janet Osei, name
  "Outfall EPA permits"). At 05:16 GMT the connector page showed **300 indexed objects** (every permit). Screenshot: `graph-connector-production.png`.
- Rovo search on one-atlas-wyjp, query "Spring Creek months to EPA's six-month count" (05:17 GMT): the answer reads "The University Area Joint Authority Spring Creek STP (PA0026239) met the EPA's six-month count as of September 2026", citing the connector's object (EPA Detailed Facility Report link) and Outfall's Confluence packets. Screenshot: `rovo-search-graph.png`.
- Jira Automation (05:19 GMT): Global automation → Create flow → Manual trigger from work item → **Outfall: refresh months to
  EPA flag** (its settings form fills `{{issue.key}}`) → enabled. Run on PA26239-1 (Spring Creek outfall 001): audit record
  0f5fb709-d6eb-4361-a3ab-049b7327cafd, scope "Outfall PA0026239 · …Spring Creek STP", **Success**, 3.13 s, the action step
  "Action executed successfully". Screenshot: `automation-production.png`. The first attempt showed the action had no settings
  form, so its required work item key could not be set; 2.8.0 added the form.

## Certification packet space (2026-12-17, about 06:26 GMT)

Created the Confluence space **Environmental Compliance** (key ENV) on one-atlas-wyjp. With no space saved in Outfall's settings, Outfall picks a space whose name mentions environment or compliance, so new packets go there. An admin can choose another space under Settings → Certification packets.
