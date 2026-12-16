// Add a month's report for a permit: store the values, recompute months to EPA flag, and open
// the work Jira needs: the monthly report to sign off, one item per value over its limit, and a
// 24-hour report on file for a maximum-limit breach on a pollutant the permit lists for it.
import { route } from '@forge/api';
import { sql } from '@forge/sql';
import { publishGlobal } from '@forge/realtime';
import { post, adf } from '../jira/jira-rest.js';
import { NEXT_REPORTS } from '../permits/snapshot-chunks.js';
import { loadPermit } from '../permits/store.js';
import { statusOf } from '../permits/status.js';
import { batches } from '../permits/sql-text.js';
import { monthIndex, monthLabel } from '../engine/calendar.js';

export { assessReport, worstPerMonth, isMaximum };
import { assessReport, worstPerMonth, isMaximum } from './assess.js';
import { titleCase, pollutantName, formatValue } from '../strip/words.js';
import { syncOutfallItems, ITEM_PROP } from '../tracking/sync-items.js';
import { appendAudit } from '../guard/audit.js';
import { itemsFor, recordItems } from '../tracking/item-store.js';
import { requireProject } from '../jira/permissions.js';
import { validateRows } from './validate-rows.js';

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
export async function addReport(npdes, rows, accountId) {
  const permit = await loadPermit(npdes);
  if (!permit) throw new Error(`${npdes} is not in Outfall's records`);
  const tracked = (await sql.prepare('SELECT * FROM tracked WHERE npdes = ?').bindParams(npdes).execute()).rows[0];
  if (!tracked) throw new Error(`Track ${npdes} in Jira before adding its reports.`);
  await requireProject(accountId, tracked.project_id, ['CREATE_ISSUES'], 'add a report');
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
  const existing = (await itemsFor(npdes, month)).find((i) => i.kind === 'report');
  if (existing) {
    throw new Error(`${monthLabel(monthIndex(month))} is already added for ${npdes} (${existing.issue_key}). Outfall opens a month's work once.`);
  }
  const list24h = JSON.parse(tracked.list24h || '[]');
  const assessed = assessReport(permit, report, list24h);
  const known = new Set(permit.limits.map((l) => l.id));
  const values = worstPerMonth(report, permit).filter((r) => known.has(r.limitId)).map((r) => [r.limitId, r.month, r.value, r.nodi || '', '', '', '', r.limit ?? null, r.qualifier || '', r.unit || null, 'import', npdes]);
  for (const s of batches('REPLACE INTO dmr_value (limit_id,month,value_std,nodi,violation,rnc,received,limit_std,qualifier,unit,source,npdes) VALUES', values)) {
    await sql.executeRaw(s);
  }
  const updated = await loadPermit(npdes);
  const st = statusOf(updated, assessed.month);
  await sql.prepare('REPLACE INTO permit_status (npdes,as_of,months_to_flag,driver_limit,driver_name,driver_outfall,epa_last_flag,epa_last_q,updated_ms) VALUES (?,?,?,?,?,?,?,?,?)')
    .bindParams(st.npdes, st.asOf, st.monthsToFlag, st.driverLimit, st.driverName, st.driverOutfall, st.epaLastFlag, st.epaLastQuarter, Date.now()).execute();

  const outfalls = await syncOutfallItems(npdes, updated);
  const created = await openWork(tracked, updated, assessed, outfalls);
  const audit = await appendAudit('import', npdes, { month: assessed.month, values: values.length, before: assessed.before, after: assessed.after, created: created.map((c) => c.key), by: accountId });
  try {
    await publishGlobal(BOARD_CHANNEL, JSON.stringify({ npdes, month: assessed.month, monthsToFlag: st.monthsToFlag, at: Date.now() }));
  } catch (e) {
    console.log(`realtime publish failed: ${e}`);
  }
  return { npdes, month: assessed.month, values: values.length, before: assessed.before, after: assessed.after,
    over: assessed.over.length, investigations: assessed.groups.length, created, projectKey: tracked.project_key, audit: audit.hash };
}

async function openWork(tracked, permit, assessed, outfalls) {
  const label = monthLabel(monthIndex(assessed.month));
  const project = { id: tracked.project_id };
  const issuetype = { id: tracked.outfall_issue };
  const base = { npdes: permit.npdes, month: assessed.month };
  const updates = [{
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
  }];
  for (const g of assessed.groups) {
    const name = pollutantName(g.name);
    const statOf = (o) => (o.limit.monthlyAvg ? 'monthly average' : (o.limit.statDesc || 'limit').toLowerCase());
    const lines = g.values.map((o) => `${statOf(o)}: ${formatValue(o.value)} ${o.unit} against ${formatValue(o.limitValue)} (${Math.round(o.pct)}% over${o.far ? ', far over the limit' : ''})`);
    const m = g.monthly;
    updates.push({
      fields: {
        project, issuetype,
        labels: ['outfall', 'outfall-over', ...(g.flagNext ? ['epa-flag-next'] : [])],
        summary: `${g.flagNext ? 'EPA flag next · ' : ''}Over the limit · ${name} · outfall ${g.outfall} · ${label}`,
        description: adf([
          `${label}, ${name} at outfall ${g.outfall}: ${g.values.length} ${g.values.length === 1 ? 'value' : 'values'} over the limit.`,
          ...lines,
          m ? `Months to EPA flag on the monthly-average limit: ${m.monthsBefore ?? '–'} before this report, ${m.monthsAfter ?? '–'} after it.` : 'No monthly-average limit broke: the six-month count does not move, but EPA can still flag a maximum-limit breach (code X).',
          g.flagNext ? 'This report completes EPA\'s six-month arithmetic for this pollutant (40 CFR 123.45, Appendix A).' : '',
          'Record the cause and a one-line note in the Outfall panel (here or on the monthly report) before the month can be signed off.',
        ]),
      },
      properties: [{ key: ITEM_PROP, value: { ...base, kind: 'over', parameter: g.parameter, outfall: g.outfall } }],
    });
    if (g.needs24h) {
      const o = g.needs24h;
      updates.push({
        fields: {
          project, issuetype, labels: ['outfall', 'outfall-24h'],
          summary: `24-hour report on file · ${name} maximum · outfall ${g.outfall} · ${label}`,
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
  const created = [];
  for (let i = 0; i < updates.length; i += 50) {
    const r = await post(route`/rest/api/3/issue/bulk`, { issueUpdates: updates.slice(i, i + 50) });
    if (r.errors && r.errors.length) console.log('bulk create errors', JSON.stringify(r.errors).slice(0, 800));
    created.push(...r.issues);
  }
  const kinds = updates.map((u) => u.properties[0].value.kind);
  const result = created.map((c, i) => ({ key: c.key, id: c.id, kind: kinds[i] }));
  await recordItems(created.map((c, i) => ({ key: c.key, id: c.id, ...updates[i].properties[0].value })));
  // link each new item to its outfall
  const outfallKey = new Map(outfalls.map((o) => [o.outfall, o.key]));
  for (let i = 0; i < result.length; i++) {
    const of = updates[i].properties[0].value.outfall;
    const target = of && outfallKey.get(of);
    if (!target) continue;
    try {
      await post(route`/rest/api/3/issueLink`, { type: { name: 'Relates' }, inwardIssue: { key: result[i].key }, outwardIssue: { key: target } });
    } catch (e) {
      console.log(`link failed: ${e}`);
    }
  }
  return result;
}
