// Forge entry point. Each feature lives in its own folder at the repo root; this file only
// gathers the handlers the manifest names.
import * as resolverPkg from '@forge/resolver';
import { seedProgress, startSeed, seedConsumer } from '../permits/seed.js';
import { loadPermit, boardRows } from '../permits/store.js';
import { SNAPSHOT } from '../permits/snapshot-chunks.js';
import { trackPermit, trackedRow } from '../tracking/track-permit.js';
import { addReport, bundledReport, isMaximum } from '../reports/add-report.js';
import { issueItem, setCause, packetDownload, auditDownload } from '../tracking/issue-item.js';
import { signoffGuard } from '../guard/signoff-guard.js';
import { onIssueUpdated } from '../guard/on-signoff.js';
import { outfallsNearFlag } from '../jira/jql-function.js';
import * as clerk from '../clerk/clerk.js';
import { syncGraph, validateConnection, onConnectionChange } from '../graph/connector.js';
import { dailyRefresh } from '../tracking/daily-refresh.js';
import { RULE_BOOKS } from '../rules/rule-book.js';

// @forge/resolver is CommonJS; under "type": "module" its default export arrives nested.
const Resolver = resolverPkg.default?.default ?? resolverPkg.default ?? resolverPkg;
const resolver = new Resolver();
const npdesOf = (payload) => String(payload?.npdes || '').trim().toUpperCase();

resolver.define('progress', () => seedProgress());
resolver.define('start-seed', () => startSeed());
resolver.define('reload-seed', () => startSeed({ force: true }));
resolver.define('permit', ({ payload }) => loadPermit(npdesOf(payload)));
resolver.define('board', () => boardRows());
resolver.define('tracked', async ({ payload }) => {
  const t = await trackedRow(npdesOf(payload));
  return t ? { projectKey: t.project_key, list24h: JSON.parse(t.list24h || '[]') } : null;
});
resolver.define('next-report', ({ payload }) => {
  const rows = bundledReport(npdesOf(payload));
  return rows ? { month: rows[0].month, values: rows.length } : null;
});
resolver.define('maximum-limits', async ({ payload }) => {
  const p = await loadPermit(npdesOf(payload));
  if (!p) return [];
  const seen = new Map();
  for (const l of p.limits) if (isMaximum(l) && !seen.has(l.parameter)) seen.set(l.parameter, { parameter: l.parameter, name: l.name, statDesc: l.statDesc });
  return [...seen.values()];
});
resolver.define('track', ({ payload, context }) => trackPermit(npdesOf(payload), context.accountId, payload.list24h || []));
resolver.define('add-report', ({ payload, context }) => addReport(npdesOf(payload), payload.rows || null, context.accountId));
resolver.define('issue-item', ({ context }) => issueItem(context.extension.issue.key));
resolver.define('set-cause', ({ payload, context }) => setCause(context.extension.issue.key, payload.cause, context.accountId));
resolver.define('packet', ({ context }) => packetDownload(context.extension.issue.key));
resolver.define('audit', ({ context }) => auditDownload(context.extension.issue.key));
resolver.define('rule-book', () => ({ books: RULE_BOOKS, snapshot: SNAPSHOT }));

export const handler = resolver.getDefinitions();
export { seedConsumer, signoffGuard, onIssueUpdated, validateConnection, onConnectionChange, dailyRefresh };

export const jqlNearFlag = (args) => outfallsNearFlag(args);
export const actionMonthsToFlag = (p) => clerk.monthsToFlagAction(p);
export const actionExplainWindow = (p) => clerk.explainWindowAction(p);
export const actionQuarterStatus = (p) => clerk.quarterStatusAction(p);
export const actionCompareWithEpa = (p) => clerk.compareWithEpaAction(p);
export const actionOpen24h = (p) => clerk.open24hReportsAction(p);
export const actionSignoffReady = (p) => clerk.signoffReadyAction(p);
export const automationMonthsToFlag = (p) => clerk.automationMonthsToFlag(p);
export const graphSync = () => syncGraph();
export { opsTrigger } from '../devtools/ops-trigger.js';
