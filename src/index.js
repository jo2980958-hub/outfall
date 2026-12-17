// Forge entry point. Each feature lives in its own folder at the repo root; this file only
// gathers the handlers the manifest names.
import * as resolverPkg from '@forge/resolver';
import { kvs } from '@forge/kvs';
import { seedProgress, startSeed, seedConsumer } from '../permits/seed.js';
import { loadPermit, boardRows } from '../permits/store.js';
import { SNAPSHOT } from '../permits/snapshot-chunks.js';
import { trackPermit, trackedRow, projectGone, forgetTracking } from '../tracking/track-permit.js';
import { itemsFor } from '../tracking/item-store.js';
import { addReport, bundledReport, isMaximum } from '../reports/add-report.js';
import { issueItem, setCause, setCauses, set24h, packetDownload, auditDownload } from '../tracking/issue-item.js';
import { settings } from '../rulebook/settings.js';
import { signoffGuard } from '../guard/signoff-guard.js';
import { onIssueUpdated } from '../guard/on-signoff.js';
import { saveSpaceKey } from '../guard/packet-space.js';
import { outfallsNearFlag } from '../jira/jql-function.js';
import * as clerk from '../clerk/clerk.js';
import { syncGraph, validateConnection, onConnectionChange } from '../graph/connector.js';
import { dailyRefresh } from '../tracking/daily-refresh.js';
import { RULE_BOOKS } from '../rules/rule-book.js';
import { requireJiraAdmin } from '../jira/permissions.js';

// @forge/resolver is CommonJS; under "type": "module" its default export arrives nested.
const Resolver = resolverPkg.default?.default ?? resolverPkg.default ?? resolverPkg;
const resolver = new Resolver();
// Every resolver answers; a failure comes back as { error } in plain words for the page to show.
const define = (name, fn) => resolver.define(name, async (req) => {
  try {
    return await fn(req);
  } catch (e) {
    console.log(`resolver ${name} failed: ${e && e.stack ? e.stack : e}`);
    return { error: String(e && e.message ? e.message : e).replace(/^Error: /, '') };
  }
});
const npdesOf = (payload) => String(payload?.npdes || '').trim().toUpperCase();

define('progress', () => seedProgress());
define('start-seed', () => startSeed());
define('reload-seed', async ({ context }) => { await requireJiraAdmin(context.accountId, "reload Outfall's permit data"); return startSeed({ force: true }); });
define('permit', ({ payload }) => loadPermit(npdesOf(payload)));
define('board', () => boardRows());
define('tracked', async ({ payload }) => {
  const npdes = npdesOf(payload);
  const t = await trackedRow(npdes);
  if (!t) return null;
  // the project was deleted in Jira: the permit is back to EPA's records and can be tracked again
  if (await projectGone(t)) {
    await forgetTracking(npdes);
    return { gone: true };
  }
  return { projectKey: t.project_key, list24h: JSON.parse(t.list24h || '[]') };
});
define('next-report', async ({ payload }) => {
  const npdes = npdesOf(payload);
  const rows = bundledReport(npdes);
  if (!rows) return null;
  // which daily or instantaneous maxima broke in it (the 24-hour list suggestion)
  const p = await loadPermit(npdes);
  const byId = new Map((p ? p.limits : []).map((l) => [l.id, l]));
  const maximaOver = [...new Set(rows.filter((r) => {
    const l = byId.get(r.limitId);
    if (!l || !isMaximum(l) || r.value === null || r.nodi) return false;
    const L = r.limit ?? l.limit;
    const q = r.qualifier || l.qualifier;
    return (q === '>=' || q === '>') ? r.value < L : r.value > L;
  }).map((r) => byId.get(r.limitId).parameter))];
  // already added: the panel links to that month's report instead of offering to add it again
  const report = (await itemsFor(npdes, rows[0].month).catch(() => [])).find((i) => i.kind === 'report');
  return { month: rows[0].month, values: rows.length, maximaOver, ...(report ? { added: report.issue_key } : {}) };
});
define('maximum-limits', async ({ payload }) => {
  const p = await loadPermit(npdesOf(payload));
  if (!p) return [];
  const seen = new Map();
  for (const l of p.limits) if (isMaximum(l) && !seen.has(l.parameter)) seen.set(l.parameter, { parameter: l.parameter, name: l.name, statDesc: l.statDesc });
  return [...seen.values()];
});
define('track', ({ payload, context }) => trackPermit(npdesOf(payload), context.accountId, payload.list24h || []));
define('add-report', ({ payload, context }) => addReport(npdesOf(payload), payload.rows || null, context.accountId));
define('issue-item', ({ context }) => issueItem(context.extension.issue.key));
// payload.issueKey: another item of the same permit and month, when saved from the monthly report
define('set-cause', ({ payload, context }) => setCause(context.extension.issue.key, payload.cause, context.accountId, payload.note, payload.issueKey));
define('set-causes', ({ payload, context }) => setCauses(context.extension.issue.key, payload.keys, payload.cause, payload.note, context.accountId));
define('set-24h', ({ payload, context }) => set24h(context.extension.issue.key, payload, context.accountId, payload.issueKey));
define('packet', ({ context }) => packetDownload(context.extension.issue.key));
define('audit', ({ context }) => auditDownload(context.extension.issue.key));
define('prefs', async ({ context }) => (await kvs.get(`prefs:${context.accountId}`)) || {});
define('set-prefs', async ({ payload, context }) => {
  const prev = (await kvs.get(`prefs:${context.accountId}`)) || {};
  const next = { ...prev, welcomeDismissed: Boolean(payload.welcomeDismissed ?? prev.welcomeDismissed) };
  await kvs.set(`prefs:${context.accountId}`, next);
  return next;
});
define('rule-book', () => ({ books: RULE_BOOKS, snapshot: SNAPSHOT }));
define('settings', () => settings());
define('set-packet-space', async ({ payload, context }) => { await requireJiraAdmin(context.accountId, 'choose where certification packets go'); return { packetSpace: await saveSpaceKey(String(payload?.key || '')) }; });

export const handler = resolver.getDefinitions();
export { seedConsumer, signoffGuard, onIssueUpdated, validateConnection, onConnectionChange, dailyRefresh };

export const jqlNearFlag = (args) => outfallsNearFlag(args);
export const actionMonthsToFlag = (p) => clerk.monthsToFlagAction(p);
export const actionExplainWindow = (p) => clerk.explainWindowAction(p);
export const actionQuarterStatus = (p) => clerk.quarterStatusAction(p);
export const actionCompareWithEpa = (p) => clerk.compareWithEpaAction(p);
export const actionOpen24h = (p) => clerk.open24hReportsAction(p);
export const actionSignoffReady = (p) => clerk.signoffReadyAction(p);
export const actionCeiling = (p) => clerk.monthlyCeilingAction(p);
export const automationMonthsToFlag = (p) => clerk.automationMonthsToFlag(p);
export const graphSync = () => syncGraph();
