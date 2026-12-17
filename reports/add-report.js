// Add a month's report for a permit: store the values, recompute months to EPA flag, and open
// the work Jira needs: the monthly report to sign off, one item per value over its limit, and a
// 24-hour report on file for a maximum-limit breach on a pollutant the permit lists for it.
import { route } from '@forge/api';
import { requireGuard } from '../guard/attach-guard.js';
import { sql } from '@forge/sql';
import { publishGlobal } from '@forge/realtime';
import { post, adf, matchBulk } from '../jira/jira-rest.js';
import { NEXT_REPORTS } from '../permits/snapshot-chunks.js';
import { loadPermit } from '../permits/store.js';
import { latestMonth, statusOf } from '../permits/status.js';
import { writeStatus } from '../permits/status-store.js';
import { batches } from '../permits/sql-text.js';
import { monthIndex, monthLabel } from '../engine/calendar.js';

export { assessReport, worstPerMonth, isMaximum };
import { assessReport, worstPerMonth, isMaximum } from './assess.js';
import { titleCase, pollutantName, formatValue, monthsPhrase } from '../strip/words.js';

const lowerFirst = (t) => t.charAt(0).toLowerCase() + t.slice(1);
import { syncOutfallItems, ITEM_PROP } from '../tracking/sync-items.js';
import { appendAudit } from '../guard/audit.js';
import { itemsFor, recordItems } from '../tracking/item-store.js';
import { requireProject } from '../jira/permissions.js';
import { validateRows } from './validate-rows.js';
import { createInChunks } from './bulk-create.js';
import { missingItems } from '../guard/signoff-rules.js';
import { monthRows, monthValues } from '../guard/packet.js';

export const BOARD_CHANNEL = 'outfall-board';

/**
 * @typedef {object} ReportRow
 * @property {string} limitId
 * @property {string} month "YYYY-MM"
 * @property {number | null} value
 * @property {string} [nodi]
 * @property {number} [limit]
 * @property {string} [qualifier]
 */

/** The bundled next report for a permit (the month after the snapshot), as ReportRows. @param {string} npdes */
export function bundledReport(npdes) {
  const r = NEXT_REPORTS[npdes];
  if (!r) return null;
  return r.rows.map((v) => ({ limitId: r.limits[v[0]], month: v[1], value: v[2], nodi: v[3] || '', limit: v[7], qualifier: v[8], unit: v[9], received: v[6] }));
}

/**
 * @param {string} npdes
 * @param {ReportRow[] | null} rows null = the bundled next report
 * @param {string} accountId
 */
const LOCK_MS = 10 * 60 * 1000;

/** @template T @param {string} npdes @param {string} month @param {() => Promise<T>} fn @returns {Promise<T>} */
export async function withMonthLock(npdes, month, fn) {
  const now = Date.now();
  try {
    await sql.prepare('INSERT INTO month_lock (npdes, month, ms) VALUES (?, ?, ?)').bindParams(npdes, month, now).execute();
  } catch {
    // a lock left behind by a run that died is taken over after ten minutes
    await sql.prepare('UPDATE month_lock SET ms = ? WHERE npdes = ? AND month = ? AND ms < ?').bindParams(now, npdes, month, now - LOCK_MS).execute();
    const held = (await sql.prepare('SELECT ms FROM month_lock WHERE npdes = ? AND month = ?').bindParams(npdes, month).execute()).rows[0];
    if (Number(held?.ms) !== now) throw new Error(`${monthLabel(monthIndex(month))} for ${npdes} is already being added. Wait a minute, then reload.`);
  }
  try {
    return await fn();
  } finally {
    await sql.prepare('DELETE FROM month_lock WHERE npdes = ? AND month = ? AND ms = ?').bindParams(npdes, month, now).execute().catch(() => {});
  }
}

export async function addReport(npdes, rows, accountId) {
  const permit = await loadPermit(npdes);
  if (!permit) throw new Error(`${npdes} is not in Outfall's records`);
  const tracked = (await sql.prepare('SELECT * FROM tracked WHERE npdes = ?').bindParams(npdes).execute()).rows[0];
  if (!tracked) throw new Error(`Track ${npdes} in Jira before adding its reports.`);
  await requireProject(accountId, tracked.project_id, ['CREATE_ISSUES'], 'add a report');
  // make sure the sign-off guard on the project's workflow is this install's (idempotent); without
  // it nothing is added
  await requireGuard(tracked);
  let report;
  if (rows) {
    const v = validateRows(rows, permit);
    if (!v.ok) throw new Error(v.error);
    report = v.rows;
  } else {
    report = bundledReport(npdes);
  }
  if (!report || !report.length) throw new Error(`No report to add for ${npdes}.`);
  const month = report[0].month;
  // one add per permit and month at a time: a double click, or two people adding the same month, must
  // not open the month's work twice
  return withMonthLock(npdes, month, async () => {
    const list24h = JSON.parse(tracked.list24h || '[]');
    const monthItems = await itemsFor(npdes, month);
    if (monthItems.length) return reopenMissing(tracked, permit, month, monthItems, list24h, accountId);
    const assessed = assessReport(permit, report, list24h);
    const known = new Set(permit.limits.map((l) => l.id));
    const values = worstPerMonth(report, permit).filter((r) => known.has(r.limitId)).map((r) => [r.limitId, r.month, r.value, r.nodi || '', '', '', '', r.limit ?? null, r.qualifier || '', r.unit || null, 'import', npdes]);
    for (const s of batches('REPLACE INTO dmr_value (limit_id,month,value_std,nodi,violation,rnc,received,limit_std,qualifier,unit,source,npdes) VALUES', values)) {
      await sql.executeRaw(s);
    }
    // every value the report carried, concentration and load alike, for the packet and the panels
    const unitOf = new Map(permit.limits.map((l) => [l.id, l.unit]));
    const reported = worstPerMonth(report, permit, true).filter((r) => known.has(r.limitId))
      .map((r) => [r.limitId, r.month, r.unit || unitOf.get(r.limitId) || '', r.value, r.nodi || '', r.limit ?? null, r.qualifier || '', npdes]);
    for (const s of batches('REPLACE INTO report_value (limit_id,month,unit,value_std,nodi,limit_std,qualifier,npdes) VALUES', reported)) {
      await sql.executeRaw(s);
    }
    const updated = await loadPermit(npdes);
    // the headline is always as of the latest month on record, even when an older gap was filled in
    const st = statusOf(updated, latestMonth(updated));
    await writeStatus(st);

    const outfalls = await syncOutfallItems(npdes, updated);
    const { created, failed } = await openWork(tracked, updated, assessed, outfalls);
    const audit = await appendAudit('import', npdes, { month: assessed.month, values: values.length, before: assessed.before, after: assessed.after, created: created.map((c) => c.key), refused: failed.map((f) => f.summary), by: accountId });
    try {
      await publishGlobal(BOARD_CHANNEL, JSON.stringify({ npdes, month: assessed.month, monthsToFlag: st.monthsToFlag, at: Date.now() }));
    } catch (e) {
      console.log(`realtime publish failed: ${e}`);
    }
    if (failed.length) throw refusedError(failed, assessed.month);
    return { npdes, month: assessed.month, values: values.length, before: assessed.before, after: assessed.after,
      over: assessed.over.length, investigations: assessed.groups.length, created, projectKey: tracked.project_key, audit: audit.hash };
  });
}

/** Jira refused some of the month's work items: say which, and how to open them. */
function refusedError(failed, month) {
  const label = monthLabel(monthIndex(month));
  const why = failed.map((f) => (typeof f.error === 'string' ? f.error : JSON.stringify(f.error?.elementErrors?.errors || f.error || ''))).find(Boolean) || '';
  return new Error(`Jira refused ${failed.length} of the ${label} work items: ${failed.map((f) => f.summary).join('; ')}${why ? ` (${why.slice(0, 200)})` : ''}. `
    + `The values are saved, and sign-off stays refused until every value over its limit has its item. Add the ${label} report again to open the missing ones.`);
}

/**
 * A month already has work items: open only the ones its stored values call for and Outfall has no
 * record of (Jira refused them the first time); refuse when nothing is missing.
 */
async function reopenMissing(tracked, permit, month, monthItems, list24h, accountId) {
  const label = monthLabel(monthIndex(month));
  const report = monthItems.find((i) => i.kind === 'report');
  const missing = missingItems(monthRows(permit, month), monthItems, list24h);
  if (report && !missing.length) {
    throw new Error(`${label} is already added for ${permit.npdes} (${report.issue_key}). Outfall opens a month's work once.`);
  }
  // the month as stored, read against the permit as it stood before it
  const rows = monthValues(permit, month).map((v) => ({ limitId: permit.limits[v[0]].id, month, value: v[2], nodi: v[3], limit: v[7], qualifier: v[8], unit: v[9] }));
  const assessed = assessReport({ ...permit, values: permit.values.filter((v) => v[1] !== month), reported: [] }, rows, list24h);
  const want = new Set([...(report ? [] : ['report||']), ...missing.map((m) => `${m.kind}|${m.outfall}|${m.parameter}`)]);
  const outfalls = await syncOutfallItems(permit.npdes, permit);
  const { created, failed } = await openWork(tracked, permit, assessed, outfalls, want);
  const audit = await appendAudit('import-reopen', permit.npdes, { month, created: created.map((c) => c.key), refused: failed.map((f) => f.summary), by: accountId });
  if (failed.length) throw refusedError(failed, month);
  return { npdes: permit.npdes, month, values: rows.length, before: assessed.before, after: assessed.after,
    over: assessed.over.length, investigations: assessed.groups.length, created, projectKey: tracked.project_key, audit: audit.hash, reopened: true };
}

/**
 * Open the month's work items. With `want`, only those keys ("report||", "over|outfall|parameter",
 * "24h|outfall|parameter"). What Jira refuses comes back in `failed`.
 */
async function openWork(tracked, permit, assessed, outfalls, want = null) {
  const wanted = (k) => !want || want.has(k);
  const label = monthLabel(monthIndex(assessed.month));
  const project = { id: tracked.project_id };
  const issuetype = { id: tracked.outfall_issue };
  const base = { npdes: permit.npdes, month: assessed.month };
  const updates = wanted('report||') ? [{
    fields: {
      project, issuetype, labels: ['outfall', 'outfall-report'],
      summary: `Monthly report · ${label} · ${permit.npdes}`,
      description: adf([
        `Internal sign-off for the ${label} monthly report of ${titleCase(permit.name)} (${permit.npdes}).`,
        'Moving this item to Done is the sign-off. Outfall refuses it while a 24-hour report on file for the month is incomplete or open, or a value over its limit has no cause and note.',
        'On sign-off Outfall writes the certification packet the signatory takes to NetDMR.',
      ]),
    },
    properties: [{ key: ITEM_PROP, value: { ...base, kind: 'report' } }],
  }] : [];
  for (const g of assessed.groups) {
    const name = pollutantName(g.name);
    const statOf = (o) => (o.limit.monthlyAvg ? 'monthly average' : (o.limit.statDesc || 'limit').toLowerCase());
    const lines = g.values.map((o) => `${statOf(o)}: ${formatValue(o.value)} ${o.unit} against ${formatValue(o.limitValue)} (${Math.round(o.pct)}% over${o.far ? ', far over the limit' : ''})`);
    const m = g.monthly;
    if (wanted(`over|${g.outfall}|${g.parameter}`)) updates.push({
      fields: {
        project, issuetype,
        labels: ['outfall', 'outfall-over', ...(g.flagNext ? ['epa-flag-next'] : [])],
        summary: `${g.flagNext ? 'EPA flag next · ' : ''}Over the limit · ${name} · outfall ${g.outfall} · ${label}`,
        description: adf([
          `${label}, ${name} at outfall ${g.outfall}: ${g.values.length} ${g.values.length === 1 ? 'value' : 'values'} over the limit.`,
          ...lines,
          m ? `On the monthly-average limit: ${m.monthsBefore == null ? '–' : lowerFirst(monthsPhrase(m.monthsBefore))} before this report, ${m.monthsAfter == null ? '–' : lowerFirst(monthsPhrase(m.monthsAfter))} after it.` : 'No monthly-average limit broke: the six-month count does not move, but EPA can still flag a maximum-limit breach (code X).',
          g.flagNext ? 'This report completes EPA\'s six-month arithmetic for this pollutant (40 CFR 123.45, Appendix A).' : '',
          'Record the cause and a one-line note in the Outfall panel (here or on the monthly report) before the month can be signed off.',
        ]),
      },
      properties: [{ key: ITEM_PROP, value: { ...base, kind: 'over', parameter: g.parameter, outfall: g.outfall } }],
    });
    if (g.needs24h && wanted(`24h|${g.outfall}|${g.parameter}`)) {
      const o = g.needs24h;
      updates.push({
        fields: {
          project, issuetype, labels: ['outfall', 'outfall-24h'],
          summary: `24-hour report · ${name} maximum · outfall ${g.outfall} · ${label}`,
          description: adf([
            `${name} broke its ${statOf(o)} limit at outfall ${g.outfall} in ${label}: ${formatValue(o.value)} ${o.unit} against ${formatValue(o.limitValue)}.`,
            'Your permit lists this pollutant for 24-hour reporting: a phone call to the permitting authority within 24 hours of becoming aware, and a written report within 5 days (40 CFR 122.41(l)(6)).',
            'Before the monthly report is signed off, Outfall checks that this report is on file: record the date you phoned, the date the written report went and its reference in the Outfall panel, then close this item.',
          ]),
        },
        properties: [{ key: ITEM_PROP, value: { ...base, kind: '24h', parameter: g.parameter, outfall: g.outfall } }],
      });
    }
  }
  /** @type {{ request: any, issue: { id: string, key: string } }[]} */
  const { made, failed } = await createInChunks(updates,
    async (chunk) => matchBulk(chunk, await post(route`/rest/api/3/issue/bulk`, { issueUpdates: chunk })),
    (m) => recordItems(m.map(({ issue, request }) => ({ key: issue.key, id: issue.id, ...request.properties[0].value }))));
  if (failed.length) console.log('bulk create errors', JSON.stringify(failed).slice(0, 800));
  const result = made.map(({ issue, request }) => ({ key: issue.key, id: issue.id, kind: request.properties[0].value.kind }));
  // link each new item to its outfall
  const outfallKey = new Map(outfalls.map((o) => [o.outfall, o.key]));
  for (let i = 0; i < result.length; i++) {
    const of = made[i].request.properties[0].value.outfall;
    const target = of && outfallKey.get(of);
    if (!target) continue;
    try {
      await post(route`/rest/api/3/issueLink`, { type: { name: 'Relates' }, inwardIssue: { key: result[i].key }, outwardIssue: { key: target } });
    } catch (e) {
      console.log(`link failed: ${e}`);
    }
  }
  return { created: result, failed };
}
