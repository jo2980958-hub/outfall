// Add a month's report for a permit: store the values, recompute months to EPA flag, and open
// the work Jira needs: the monthly report to sign off, one item per value over its limit, and a
// 24-hour report for a maximum-limit breach on a pollutant the permit lists for it.
import { route } from '@forge/api';
import { sql } from '@forge/sql';
import { publishGlobal } from '@forge/realtime';
import { post, adf } from '../jira/jira-rest.js';
import { NEXT_REPORTS } from '../permits/snapshot-chunks.js';
import { loadPermit } from '../permits/store.js';
import { statusOf } from '../permits/status.js';
import { batches } from '../permits/sql-text.js';
import { isOver, overPercent, farOverLine, isQualifier } from '../engine/limits.js';
import { monthIndex, monthLabel } from '../engine/calendar.js';
import { buildSeries, permitStatus } from '../engine/permit.js';
import { engineInputs } from '../permits/from-bundle.js';
import { titleCase, pollutantName, formatValue } from '../strip/words.js';
import { syncOutfallItems, ITEM_PROP } from '../tracking/sync-items.js';
import { appendAudit } from '../guard/audit.js';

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
  return r.rows.map((v) => ({ limitId: r.limits[v[0]], month: v[1], value: v[2], nodi: v[3] || '', limit: v[7], qualifier: v[8], received: v[6] }));
}

/** Is this limit a maximum (daily, weekly or instantaneous)? @param {any} l */
export function isMaximum(l) {
  return !l.monthlyAvg && /MAX|MX/i.test(`${l.statDesc} ${l.statBase}`);
}

/**
 * Pure part: what a report changes. Exported for tests.
 * @param {any} permit bundle-shaped permit before the report
 * @param {ReportRow[]} rows
 * @param {string[]} list24h parameter codes listed for 24-hour reporting
 */
export function assessReport(permit, rows, list24h) {
  const byId = new Map(permit.limits.map((l) => [l.id, l]));
  const month = rows.reduce((m, r) => (r.month > m ? r.month : m), '');
  const before = engineView(permit, monthIndex(month) - 1);
  const after = engineView(withRows(permit, rows), monthIndex(month));
  const over = [];
  for (const r of rows) {
    const l = byId.get(r.limitId);
    if (!l || r.value === null || r.value === undefined || r.nodi) continue;
    const q = r.qualifier || l.qualifier;
    const L = r.limit ?? l.limit;
    if (!isQualifier(q) || !isOver(q, L, r.value)) continue;
    const pct = overPercent(q, L, r.value);
    const line = farOverLine(l.group);
    const b = before.byLimit.get(l.id);
    const a = after.byLimit.get(l.id);
    over.push({
      limit: l, value: r.value, limitValue: L, pct, far: line !== null && pct >= line && l.monthlyAvg,
      monthsBefore: b ?? null, monthsAfter: a ?? null, flagNext: l.monthlyAvg && a === 0 && (b ?? 99) > 0,
      needs24h: isMaximum(l) && list24h.includes(l.parameter),
    });
  }
  over.sort((x, y) => Number(y.flagNext) - Number(x.flagNext) || Number(y.needs24h) - Number(x.needs24h) || y.pct - x.pct);
  return { month, before: before.min, after: after.min, over };
}

/** Several values for one limit in one month keep the worst, as EPA's comparison does. */
export function worstPerMonth(rows, permit) {
  const byId = new Map(permit.limits.map((l) => [l.id, l]));
  const keep = new Map();
  const score = (r) => {
    const l = byId.get(r.limitId);
    if (!l || r.value === null || r.value === undefined || r.nodi) return [-1, -Infinity];
    const q = r.qualifier || l.qualifier;
    const L = r.limit ?? l.limit;
    if (!isQualifier(q)) return [-1, -Infinity];
    return [isOver(q, L, r.value) ? 1 : 0, overPercent(q, L, r.value)];
  };
  for (const r of rows) {
    const k = `${r.limitId}|${r.month}`;
    const prev = keep.get(k);
    if (!prev) { keep.set(k, r); continue; }
    const a = score(r);
    const b = score(prev);
    if (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])) keep.set(k, r);
  }
  return [...keep.values()];
}

function withRows(permit, rows) {
  const idx = new Map(permit.limits.map((l, i) => [l.id, i]));
  const extra = rows.filter((r) => idx.has(r.limitId)).map((r) => [idx.get(r.limitId), r.month, r.value, r.nodi || '', '', '', '', r.limit ?? null, r.qualifier ?? '']);
  return { ...permit, values: [...permit.values, ...extra] };
}

function engineView(permit, m) {
  const { limits, readings } = engineInputs(permit);
  const st = permitStatus(limits, buildSeries(limits, readings), m);
  return { min: st.monthsToFlag, byLimit: new Map(st.limits.map((x) => [x.id, x.monthsToFlag])) };
}

/**
 * @param {string} npdes
 * @param {ReportRow[] | null} rows null = the bundled next report
 * @param {string} accountId
 */
export async function addReport(npdes, rows, accountId) {
  const permit = await loadPermit(npdes);
  if (!permit) throw new Error(`${npdes} is not in Outfall's records`);
  const report = rows && rows.length ? rows : bundledReport(npdes);
  if (!report || !report.length) throw new Error(`No report to add for ${npdes}`);
  const tracked = (await sql.prepare('SELECT * FROM tracked WHERE npdes = ?').bindParams(npdes).execute()).rows[0];
  const list24h = tracked ? JSON.parse(tracked.list24h || '[]') : [];
  const assessed = assessReport(permit, report, list24h);
  const known = new Set(permit.limits.map((l) => l.id));
  const values = worstPerMonth(report, permit).filter((r) => known.has(r.limitId)).map((r) => [r.limitId, r.month, r.value, r.nodi || '', '', '', '', r.limit ?? null, r.qualifier || '', 'import', npdes]);
  for (const s of batches('REPLACE INTO dmr_value (limit_id,month,value_std,nodi,violation,rnc,received,limit_std,qualifier,source,npdes) VALUES', values)) {
    await sql.executeRaw(s);
  }
  const updated = await loadPermit(npdes);
  const st = statusOf(updated, assessed.month);
  await sql.prepare('REPLACE INTO permit_status (npdes,as_of,months_to_flag,driver_limit,driver_name,driver_outfall,epa_last_flag,epa_last_q,updated_ms) VALUES (?,?,?,?,?,?,?,?,?)')
    .bindParams(st.npdes, st.asOf, st.monthsToFlag, st.driverLimit, st.driverName, st.driverOutfall, st.epaLastFlag, st.epaLastQuarter, Date.now()).execute();

  let created = [];
  let outfalls = [];
  if (tracked) {
    outfalls = await syncOutfallItems(npdes, updated);
    created = await openWork(tracked, updated, assessed, outfalls);
  }
  const audit = await appendAudit('import', npdes, { month: assessed.month, values: values.length, before: assessed.before, after: assessed.after, created: created.map((c) => c.key), by: accountId });
  try {
    await publishGlobal(BOARD_CHANNEL, JSON.stringify({ npdes, month: assessed.month, monthsToFlag: st.monthsToFlag, at: Date.now() }));
  } catch (e) {
    console.log(`realtime publish failed: ${e}`);
  }
  return { npdes, month: assessed.month, values: values.length, before: assessed.before, after: assessed.after,
    over: assessed.over.length, created, projectKey: tracked ? tracked.project_key : null, audit: audit.hash };
}

async function openWork(tracked, permit, assessed, outfalls) {
  const label = monthLabel(monthIndex(assessed.month));
  const project = { id: tracked.project_id };
  const issuetype = { id: tracked.outfall_issue };
  const base = { npdes: permit.npdes, month: assessed.month };
  const fiveDays = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  const updates = [{
    fields: {
      project, issuetype, labels: ['outfall', 'outfall-report'],
      summary: `Monthly report · ${label} · ${permit.npdes}`,
      description: adf([
        `Internal sign-off for the ${label} monthly report of ${titleCase(permit.name)} (${permit.npdes}).`,
        'Moving this item to Done is the sign-off. Outfall refuses it while a 24-hour report is open or a value over its limit has no cause.',
        'On sign-off Outfall writes the certification packet the signatory takes to NetDMR.',
      ]),
    },
    properties: [{ key: ITEM_PROP, value: { ...base, kind: 'report' } }],
  }];
  for (const o of assessed.over) {
    const name = pollutantName(o.limit.name);
    const stat = o.limit.monthlyAvg ? 'monthly average' : (o.limit.statDesc || 'limit').toLowerCase();
    updates.push({
      fields: {
        project, issuetype,
        labels: ['outfall', 'outfall-over', ...(o.flagNext ? ['epa-flag-next'] : [])],
        summary: `${o.flagNext ? 'EPA flag next · ' : ''}Over the limit · ${name} (${stat}) · outfall ${o.limit.outfall} · ${label}`,
        description: adf([
          `${label}: ${formatValue(o.value)} ${o.limit.unit} against a limit of ${formatValue(o.limitValue)} ${o.limit.unit} (${Math.round(o.pct)}% over${o.far ? ', far over the limit' : ''}).`,
          o.limit.monthlyAvg ? `Months to EPA flag on this limit: ${o.monthsBefore ?? '–'} before this report, ${o.monthsAfter ?? '–'} after it.` : 'Not a monthly-average limit: it does not move the six-month count, but EPA can still flag it.',
          o.flagNext ? 'This value completes EPA\'s six-month arithmetic (40 CFR 123.45, Appendix A).' : '',
          'Record the cause in the Outfall panel before the monthly report can be signed off.',
        ]),
      },
      properties: [{ key: ITEM_PROP, value: { ...base, kind: 'over', limitId: o.limit.id, outfall: o.limit.outfall } }],
    });
    if (o.needs24h) {
      updates.push({
        fields: {
          project, issuetype, labels: ['outfall', 'outfall-24h'], duedate: fiveDays,
          summary: `24-hour report · ${name} maximum · outfall ${o.limit.outfall} · ${label}`,
          description: adf([
            `${name} broke its ${stat} limit at outfall ${o.limit.outfall}: ${formatValue(o.value)} ${o.limit.unit} against ${formatValue(o.limitValue)}.`,
            'The permit lists this pollutant for 24-hour reporting (entered at setup). Report by phone within 24 hours of becoming aware, and in writing within 5 days (40 CFR 122.41(l)(6)).',
            'Close this item when the written report has gone to the permitting authority.',
          ]),
        },
        properties: [{ key: ITEM_PROP, value: { ...base, kind: '24h', limitId: o.limit.id, outfall: o.limit.outfall } }],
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
