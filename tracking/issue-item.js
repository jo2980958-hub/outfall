// What the Outfall panel on a work item needs, and the two records it writes: the cause of a
// value over its limit (with a note), and the 24-hour report on file. Both can be written from
// the item itself or from the monthly report of the same permit and month.
import { route } from '@forge/api';
import { getIssueProperty, setIssueProperty, get } from '../jira/jira-rest.js';
import { ITEM_PROP, STATUS_PROP } from './sync-items.js';
import { PACKET_PROP, buildPacket, displayName } from '../guard/on-signoff.js';
import { packetHtml, monthRows } from '../guard/packet.js';
import { appendAudit, auditFor } from '../guard/audit.js';
import { blockers } from '../guard/signoff-guard.js';
import { decide, blockerList } from '../guard/signoff-rules.js';
import { CAUSES, checkCause, checkNote, check24hRecord } from '../guard/record-checks.js';
import { requireProject } from '../jira/permissions.js';
import { loadPermit } from '../permits/store.js';
import { monthIndex, monthLabel } from '../engine/calendar.js';
import { itemByKey, itemsFor, liveStatus, saveCause, save24h } from './item-store.js';

export { CAUSES };

const today = () => new Date().toISOString().slice(0, 10);

/**
 * One over-the-limit or 24-hour item as the panel shows it: the values that broke, and what has
 * been recorded against it.
 * @param {any} row month_item row (with its 24-hour record)
 * @param {{ summary?: string, status?: string, done?: boolean } | undefined} st live Jira status
 * @param {ReturnType<typeof monthRows>} rows the month's values
 * @param {Map<string, string>} names account id -> display name
 */
function itemView(row, st, rows, names) {
  const values = rows.filter((r) => r.outfall === row.outfall && r.parameter === row.parameter && r.over)
    .filter((r) => row.kind !== '24h' || !/average/.test(r.stat))
    .map((r) => ({ stat: r.stat, value: r.value, limit: r.limit, qualifier: r.qualifier, unit: r.unit, pct: r.pct === null ? null : Math.round(r.pct) }));
  const name = rows.find((r) => r.outfall === row.outfall && r.parameter === row.parameter)?.name || '';
  const base = { key: row.issue_key, kind: row.kind, name, outfall: row.outfall, values,
    summary: st?.summary || '', status: st?.status || '', done: Boolean(st?.done) };
  if (row.kind === 'over') {
    return { ...base, cause: row.cause || '', note: row.note || '', causeBy: names.get(row.cause_by) || '',
      causeAt: row.cause_ms ? new Date(Number(row.cause_ms)).toISOString().slice(0, 10) : '' };
  }
  return { ...base, phonedOn: row.phoned_on || '', writtenOn: row.written_on || '', reference: row.report_ref || '',
    recordBy: names.get(row.report_by) || '' };
}

/** Display names for the people who wrote the given rows. */
async function namesFor(rows) {
  const ids = [...new Set(rows.flatMap((r) => [r.cause_by, r.report_by]).filter(Boolean))];
  return new Map(await Promise.all(ids.map(async (id) => [id, await displayName(id)])));
}

/** Is the month's report already signed off? Then its records are locked. */
async function signedOff(npdes, month) {
  const report = (await itemsFor(npdes, month)).find((i) => i.kind === 'report');
  return report ? Boolean(await getIssueProperty(report.issue_key, PACKET_PROP)) : false;
}

/** @param {string} issueKey */
export async function issueItem(issueKey) {
  const item = await getIssueProperty(issueKey, ITEM_PROP);
  if (!item) return { item: null };
  if (item.kind === 'outfall') return { item, status: await getIssueProperty(issueKey, STATUS_PROP) };

  const monthText = monthLabel(monthIndex(item.month));
  if (item.kind === 'report') {
    const packet = await getIssueProperty(issueKey, PACKET_PROP);
    const b = await blockers(issueKey);
    if (!b) return { item, packet, causes: CAUSES, monthText, investigations: [], reports24h: [], blockers: [], ready: !packet };
    const permit = await loadPermit(item.npdes);
    const rows = permit ? monthRows(permit, item.month) : [];
    const names = await namesFor(b.items);
    const live = b.items.filter((i) => b.status.get(i.issue_key)?.status !== 'Deleted');
    const list = blockerList(b.reports24h, b.noCause);
    return {
      item, packet, causes: CAUSES, monthText, today: today(), locked: Boolean(packet),
      investigations: live.filter((i) => i.kind === 'over').map((i) => itemView(i, b.status.get(i.issue_key), rows, names)),
      reports24h: live.filter((i) => i.kind === '24h').map((i) => itemView(i, b.status.get(i.issue_key), rows, names)),
      blockers: packet ? [] : list, ready: !packet && decide(b.reports24h, b.noCause).result === true,
    };
  }

  // an over-the-limit item or a 24-hour report on file
  const row = await itemByKey(issueKey);
  if (!row) return { item: null };
  const [permit, status, locked] = await Promise.all([loadPermit(item.npdes), liveStatus([issueKey]), signedOff(item.npdes, item.month)]);
  const view = itemView(row, status.get(issueKey), permit ? monthRows(permit, item.month) : [], await namesFor([row]));
  return { item, causes: CAUSES, monthText, today: today(), locked, [item.kind === 'over' ? 'investigation' : 'report24h']: view };
}

/**
 * The item a write applies to: the panel's own item, or (from a monthly report) another item of
 * the same permit and month. Checks the kind, the month and the person's edit permission.
 * @param {string} contextKey the work item whose panel is open
 * @param {string | undefined} targetKey
 * @param {'over' | '24h'} kind
 * @param {string} accountId
 * @param {string} what for the permission message
 */
async function writableItem(contextKey, targetKey, kind, accountId, what) {
  const key = String(targetKey || contextKey).trim().toUpperCase();
  const words = kind === 'over' ? 'an over-the-limit item' : 'a 24-hour report on file';
  const item = await getIssueProperty(key, ITEM_PROP);
  if (!item || item.kind !== kind) throw new Error(`${key} is not ${words}.`);
  if (key !== contextKey) {
    const from = await getIssueProperty(contextKey, ITEM_PROP);
    if (!from || from.kind !== 'report') throw new Error(`Open ${key} itself to change it.`);
    if (from.npdes !== item.npdes || from.month !== item.month) {
      throw new Error(`${key} belongs to ${item.npdes} ${monthLabel(monthIndex(item.month))}, not to this monthly report (${from.npdes} ${monthLabel(monthIndex(from.month))}).`);
    }
  }
  const issue = await get(route`/rest/api/3/issue/${key}?fields=project`);
  await requireProject(accountId, issue.fields.project.id, ['EDIT_ISSUES'], what);
  if (await signedOff(item.npdes, item.month)) {
    throw new Error(`${monthLabel(monthIndex(item.month))} is signed off, so its record is locked.`);
  }
  return { key, item };
}

/**
 * @param {string} contextKey @param {string} cause @param {string} accountId @param {string} [note]
 * @param {string} [targetKey] another over-the-limit item of the same month, when saved from the monthly report
 */
export async function setCause(contextKey, cause, accountId, note = '', targetKey = undefined) {
  checkCause(cause);
  const text = checkNote(note);
  const { key, item } = await writableItem(contextKey, targetKey, 'over', accountId, 'record a cause');
  const next = { ...item, cause, note: text, causeBy: accountId, causeAt: new Date().toISOString() };
  await setIssueProperty(key, ITEM_PROP, next);
  await saveCause(key, cause, text, accountId);
  await appendAudit('cause', item.npdes, { key, month: item.month, cause, note: text, by: accountId, from: contextKey });
  return next;
}

/**
 * @param {string} contextKey
 * @param {{ phonedOn?: string, writtenOn?: string, reference?: string }} input
 * @param {string} accountId
 * @param {string} [targetKey] a 24-hour report of the same month, when saved from the monthly report
 */
export async function set24h(contextKey, input, accountId, targetKey = undefined) {
  const { key, item } = await writableItem(contextKey, targetKey, '24h', accountId, 'record the 24-hour report');
  const rec = check24hRecord(input, { month: item.month, today: today() });
  const next = { ...item, ...rec, recordBy: accountId, recordAt: new Date().toISOString() };
  await setIssueProperty(key, ITEM_PROP, next);
  await save24h(key, rec, accountId);
  await appendAudit('24h-record', item.npdes, { key, month: item.month, ...rec, by: accountId, from: contextKey });
  return { key, ...rec };
}

/** @param {string} issueKey */
export async function packetDownload(issueKey) {
  const d = await buildPacket(issueKey);
  if (!d) return null;
  return { filename: `${d.title.replace(/[^A-Za-z0-9]+/g, '-')}.html`, html: packetHtml(d), draft: d.draft };
}

/** The permit's audit trail, for guard/verify.html. @param {string} issueKey */
export async function auditDownload(issueKey) {
  const item = await getIssueProperty(issueKey, ITEM_PROP);
  if (!item) return null;
  const rows = await auditFor(item.npdes);
  return { filename: `outfall-audit-${item.npdes}.json`, json: JSON.stringify(rows, null, 1) };
}
