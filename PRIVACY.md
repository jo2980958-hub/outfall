# Outfall privacy policy

Outfall is a Forge app for Jira and Confluence. It runs on Atlassian's platform and sends no data outside Atlassian.

## What Outfall stores, and where
Everything is kept in Forge storage (Forge SQL and the key-value store) in your Atlassian site's Forge environment:
- public EPA records (ICIS-NPDES) for the permits the app ships with;
- the monthly values your team adds;
- causes, notes and 24-hour report records your team enters;
- an audit trail of imports, causes and sign-offs, which records the Atlassian account ID of the person who made each change.

## What Outfall writes to your site
Jira projects, work items, work-item properties and custom-field values for the permits you track, a sign-off check on those projects' workflows, and Confluence pages for certification packets (if Outfall is installed in Confluence).

## What it doesn't do
No third-party services, analytics, tracking or cookies. Nothing is exported.

## Removing data
Uninstalling the app removes its Forge storage under Atlassian's data-retention rules. Jira projects, work items and Confluence pages it created are ordinary site content; delete them like any other.

Contact: open an issue at https://github.com/jo2980958-hub/outfall/issues
