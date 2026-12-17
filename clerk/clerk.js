// The permit clerk: six read-only actions on the same engine, shared by the Rovo agent, the MCP
// server and Jira Automation. Each answers from Outfall's records and says so when it can't.
import { loadPermit } from '../permits/store.js';
import { prepare, stripAt, nextEpaFlag, leadBefore } from '../strip/strip-model.js';
import { ceilingFor } from '../strip/ceiling.js';
import { monthIndex, monthLabel, quarterLabel, fiscalQuarter } from '../engine/calendar.js';
import { pollutantName, monthsPhrase, stripSentence, titleCase } from '../strip/words.js';
import { getIssueProperty } from '../jira/jira-rest.js';
import { hasPermissions } from '../jira/permissions.js';
import { sql } from '@forge/sql';
import api, { route } from '@forge/api';
import { isLocked, itemByKey, liveStatus } from '../tracking/item-store.js';
import { ITEM_PROP } from '../tracking/sync-items.js';
import { signoffGuard } from '../guard/signoff-guard.js';

const clean = (s) => String(s || '').trim().toUpperCase();

async function model(npdes) {
  const p = await loadPermit(clean(npdes));
  if (!p) return null;
  return prepare(p);
}

function monthOr(m, ym) {
  if (ym && /^\d{4}-\d{2}$/.test(ym)) return Math.min(Math.max(monthIndex(ym), m.first + 5), m.last);
  return m.last;
}

const missing = (npdes) => ({ found: false, message: `${clean(npdes)} is not in Outfall's records. Outfall holds 300 Ohio and Pennsylvania permits from EPA ECHO.` });

/** months_to_flag */
export async function monthsToFlagAction({ npdesId, month }) {
  const m = await model(npdesId);
  if (!m) return missing(npdesId);
  const at = monthOr(m, month);
  const s = stripAt(m, at);
  return { found: true, npdesId: m.permit.npdes, name: titleCase(m.permit.name), asOf: monthLabel(at), monthsToFlag: s.monthsToFlag,
    words: monthsPhrase(s.monthsToFlag), sentence: stripSentence(s).text,
    closest: s.rows.slice(0, 3).map((r) => ({ pollutant: pollutantName(r.limit.name), outfall: r.limit.outfall, monthsToFlag: r.monthsToFlag })) };
}

/** monthly_ceiling: what next month must stay under, per limit close to the count. */
export async function monthlyCeilingAction({ npdesId }) {
  const m = await model(npdesId);
  if (!m) return missing(npdesId);
  const s = stripAt(m, m.last);
  const rows = s.rows.filter((r) => r.monthsToFlag <= 1).map((r) => {
    const last = r.cells.filter((c) => c.reported).pop() || {};
    const L = last.limitThen ?? r.limit.limit;
    const c = ceilingFor(m.series.get(r.limit.id), r.limit.group, m.last, r.limit.qualifier, L);
    const pollutant = pollutantName(r.limit.name);
    const unit = last.unit || r.limit.unit;
    const sentence = c.kind === 'already'
      ? `${pollutant} at outfall ${r.limit.outfall}: the six-month count is already met; next month cannot undo it.`
      : c.kind === 'none' ? `${pollutant} at outfall ${r.limit.outfall}: no single month completes the count.`
        : `For ${monthLabel(c.next)} not to complete EPA's count, keep the ${pollutant} monthly average at outfall ${r.limit.outfall} ${c.direction} ${Number(c.bound.toPrecision(3))} ${unit}${c.kind === 'far' ? ' (the far-over line)' : ' (the limit)'}.`;
    return { pollutant, outfall: r.limit.outfall, kind: c.kind, bound: c.bound, unit, direction: c.direction, month: monthLabel(c.next), sentence };
  });
  return { found: true, npdesId: m.permit.npdes, asOf: monthLabel(m.last),
    summary: rows.length ? rows.map((r) => r.sentence).join(' ') : `No limit is within one month of EPA's count as of ${monthLabel(m.last)}.`, limits: rows };
}

/** explain_window */
export async function explainWindowAction({ npdesId, month }) {
  const m = await model(npdesId);
  if (!m) return missing(npdesId);
  const at = monthOr(m, month);
  const s = stripAt(m, at);
  const r = s.rows[0];
  if (!r) return { found: true, message: `No monthly-average results in the six months to ${monthLabel(at)}.` };
  return { found: true, npdesId: m.permit.npdes, window: `${monthLabel(at - 5)} to ${monthLabel(at)}`, pollutant: pollutantName(r.limit.name),
    outfall: r.limit.outfall, limitInForce: (() => { const l = r.cells.filter((c) => c.reported).pop(); return l ? `${r.limit.qualifier} ${l.limitThen} ${l.unit}` : `${r.limit.qualifier} ${r.limit.limit} ${r.limit.unit}`; })(),
    farOverLine: r.farLine === null ? 'none' : `${r.farLine}% over`,
    months: r.cells.map((c) => ({ month: monthLabel(c.month), value: c.value, unit: c.unit, limit: c.limitThen, over: c.over, farOver: c.far, epaMarkedOver: c.epaOver })),
    rule: 'EPA flags a monthly-average limit over it in 4 of 6 months, or at or past the far-over line in 2 of 6 (40 CFR 123.45 Appendix A).',
    monthsToFlag: r.monthsToFlag };
}

/**
 * Why EPA and Outfall's quarter reading differ, in the evaluation's cause classes. Pure.
 * @param {any} m prepared model
 * @param {any} row the quarter
 */
export function differenceReason(m, row) {
  const prev = m.quarters.find((q) => q.start === row.start - 3);
  if (row.epaFlag && !row.ours) {
    if (prev && prev.epaFlag) return "EPA kept its flag on from the quarter before; Outfall reads each quarter from that quarter's own results.";
    if (prev && prev.ours) return "Outfall's six-month count was met a quarter earlier and had closed by this one.";
    const months = [row.start, row.start + 1, row.start + 2];
    const otherBreach = m.limits.some((l) => !l.monthlyAvg && months.some((k) => m.series.get(l.id)?.get(k)?.over));
    if (otherBreach) return 'The breaches that quarter were on daily-maximum or other non-monthly limits, which Outfall\'s count does not read (EPA code X).';
    return "The quarter's monthly-average breaches did not complete a six-month count.";
  }
  if (!row.epaFlag && row.ours) return `EPA coded the quarter ${row.epa || 'with no code'}, not a flag, although the six-month count was met.`;
  return '';
}

/** quarter_status */
export async function quarterStatusAction({ npdesId, quarter }) {
  const m = await model(npdesId);
  if (!m) return missing(npdesId);
  const q = quarter && /^\d{5}$/.test(quarter) ? quarter : m.quarters[m.quarters.length - 1]?.yq;
  const row = m.quarters.find((x) => x.yq === q);
  if (!row) return { found: true, message: `No record for quarter ${q}.` };
  const lead = leadBefore(m, q);
  const label = quarterLabel(q);
  const epaWords = row.epaFlag ? `EPA flagged ${label} (code ${row.epa})` : `EPA did not flag ${label} (code ${row.epa || 'none'})`;
  const oursWords = row.ours ? "Outfall's reading of the quarter also shows the six-month count met" : "Outfall's reading of the quarter does not show the six-month count met";
  const agree = row.epaFlag === row.ours;
  const reason = differenceReason(m, row);
  const warning = lead > 0 ? `Separately, Outfall's month-by-month count was at one bad month or less for the ${lead} month${lead === 1 ? '' : 's'} before the quarter began.` : 'Outfall was not warning when the quarter began.';
  return {
    found: true, npdesId: m.permit.npdes, quarter: label, epaCode: row.epa || 'none', epaFlagged: row.epaFlag, outfallReadingFlagged: row.ours, agree,
    whyTheyDiffer: reason || null, warningBeforeQuarterMonths: lead,
    summary: `${epaWords}. ${oursWords}${agree ? ', so the two agree.' : `, so they differ: ${reason}`} ${warning}`,
  };
}

/** compare_with_epa */
export async function compareWithEpaAction({ npdesId }) {
  const m = await model(npdesId);
  if (!m) return missing(npdesId);
  const rows = m.quarters.filter((q) => q.epa);
  const both = rows.filter((q) => q.epaFlag && q.ours).length;
  const epaOnly = rows.filter((q) => q.epaFlag && !q.ours).map((q) => quarterLabel(q.yq));
  const oursOnly = rows.filter((q) => !q.epaFlag && q.ours).map((q) => quarterLabel(q.yq));
  const next = nextEpaFlag(m, m.first);
  return { found: true, npdesId: m.permit.npdes, quarters: rows.length, flaggedByBoth: both, epaOnly, outfallOnly: oursOnly,
    firstEpaFlag: next ? quarterLabel(next.yq) : 'none in the records', note: 'Quarters EPA coded D, S, T, P, Q, R or U are other kinds of noncompliance or resolutions.' };
}

/**
 * Work items are read as the app, so before an action shows any of them it checks that the person
 * asking may browse the permit's project. EPA's own data needs no check: it is public.
 * @param {any} payload @param {string} npdes
 */
async function mayBrowse(payload, npdes) {
  const t = (await sql.prepare('SELECT project_id FROM tracked WHERE npdes = ?').bindParams(npdes).execute()).rows[0];
  if (!t) return true; // nothing in Jira to show
  // ask Jira as the person: it answers 200 only if they can browse the project
  const accountId = payload?.context?.accountId;
  if (accountId) return hasPermissions(accountId, { project: { id: String(t.project_id), permissions: ['BROWSE_PROJECTS'] } });
  const r = await api.asUser().requestJira(route`/rest/api/3/project/${String(t.project_id)}`).catch(() => null);
  return Boolean(r?.ok);
}
const notYours = (what) => ({ message: `You can't see ${what} in Jira, so Outfall can't show its work items to you.` });

/** open_24h_reports */
export async function open24hReportsAction(payload) {
  const npdes = clean(payload?.npdesId);
  if (!(await mayBrowse(payload, npdes))) return { npdesId: npdes, open: [], ...notYours(`permit ${npdes}'s project`) };
  const rows = (await sql.prepare("SELECT issue_key, month FROM month_item WHERE npdes = ? AND kind = '24h'").bindParams(npdes).execute()).rows;
  if (!rows.length) return { npdesId: npdes, open: [], message: 'No 24-hour reports on file for this permit in Outfall.' };
  const status = await liveStatus(rows.map((r) => r.issue_key));
  return { npdesId: npdes, open: rows.filter((r) => !status.get(r.issue_key)?.done).map((r) => ({ key: r.issue_key, month: r.month, summary: status.get(r.issue_key).summary, status: status.get(r.issue_key).status })) };
}

/** signoff_ready */
export async function signoffReadyAction(payload) {
  const key = clean(payload?.issueKey);
  const item = await getIssueProperty(key, ITEM_PROP).catch(() => null);
  if (!item || item.kind !== 'report') return { issueKey: key, ready: false, message: `${key} is not an Outfall monthly report.` };
  if (!(await mayBrowse(payload, item.npdes))) return { issueKey: key, ready: false, ...notYours(key) };
  const packet = await getIssueProperty(key, 'outfall.packet').catch(() => null);
  if (isLocked(await itemByKey(key).catch(() => null), packet) && packet) return { issueKey: key, ready: false, month: item.month, alreadySignedOff: true, message: `Already signed off by ${packet.signedBy} on ${String(packet.signedAt).slice(0, 10)}.`, packet: packet.page?.url || null };
  const d = await signoffGuard({ issue: { key } });
  return d.result ? { issueKey: key, ready: true, month: item.month, message: 'Nothing blocks sign-off.' }
    : { issueKey: key, ready: false, month: item.month, message: d.errorMessage, instruction: 'Do not sign off. Complete and close the 24-hour report on file, or record the causes first.' };
}

/** Automation action: refresh months to flag on a work item and return it. */
export async function automationMonthsToFlag(payload = {}) {
  // Automation sends the action's inputs nested under `inputs`; a direct call passes them at the top level.
  const key = clean(payload.issueKey ?? payload.inputs?.issueKey);
  const item = await getIssueProperty(key, ITEM_PROP).catch(() => null);
  const st = await getIssueProperty(key, 'outfall.status').catch(() => null);
  if (!item) return { message: `${key} is not an Outfall work item.` };
  const r = await monthsToFlagAction({ npdesId: item.npdes });
  return { message: `${key}: ${r.name || item.npdes} is ${r.words} (${r.asOf}).`, monthsToFlag: st ? st.monthsToFlag : r.monthsToFlag };
}

export { fiscalQuarter };
