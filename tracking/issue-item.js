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
import { decide, blockerList, itemValues } from '../guard/signoff-rules.js';

export { itemValues };
import { CAUSES, UPSET, checkCause, checkNote, check24hRecord } from '../guard/record-checks.js';
import { open24hForUpsets } from './open-24h.js';
import { requireProject } from '../jira/permissions.js';
import { loadPermit } from '../permits/store.js';
import { monthIndex, monthLabel } from '../engine/calendar.js';
import { isLocked, itemByKey, itemsFor, liveStatus, rekey, saveCause, save24h } from './item-store.js';
import { outfallSummary } from './outfall-view.js';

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
  const values = itemValues(row, rows)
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
  if (!report) return false;
  if (report.signed_ms !== null && report.signed_ms !== undefined) return isLocked(report, null);
  return isLocked(report, await getIssueProperty(report.issue_key, PACKET_PROP));
}

/** @param {string} issueKey */
export async function issueItem(issueKey) {
  const item = await getIssueProperty(issueKey, ITEM_PROP);
  if (!item) return { item: null };
  if (item.kind === 'outfall') {
    const [status, permit] = await Promise.all([getIssueProperty(issueKey, STATUS_PROP), loadPermit(item.npdes)]);
    return { item, status, ...outfallSummary(permit, item.outfall, status) };
  }

  const monthText = monthLabel(monthIndex(item.month));
  if (item.kind === 'report') {
    const packet = await getIssueProperty(issueKey, PACKET_PROP);
    // found by key, or by issue id after a move or project re-key (the guard looks it up the same way)
    const row = await rowFor(issueKey);
    const b = row ? await blockers(row.issue_key, row) : null;
    if (!b) {
      return { item, packet, causes: CAUSES, monthText, investigations: [], reports24h: [], ready: false,
        blockers: packet ? [] : [`Outfall has no record of ${issueKey} as a monthly report. Add the month again from the permit page.`] };
    }
    const locked = isLocked(b.item, packet);
    const permit = await loadPermit(item.npdes);
    const rows = permit ? monthRows(permit, item.month) : [];
    const names = await namesFor(b.items);
    // a deleted item stays: its value is still over and still needs a cause, or its 24-hour report is still owed
    const live = b.items;
    const list = blockerList(b.reports24h, b.noCause, b.unreadable, b.missing);
    return {
      item, packet, causes: CAUSES, monthText, today: today(), locked, reportKey: issueKey,
      investigations: live.filter((i) => i.kind === 'over').map((i) => itemView(i, b.status.get(i.issue_key), rows, names)),
      reports24h: live.filter((i) => i.kind === '24h' && b.owed.has(`${i.outfall}|${i.parameter}`)).map((i) => itemView(i, b.status.get(i.issue_key), rows, names)),
      blockers: locked ? [] : list, ready: !locked && decide(b.reports24h, b.noCause, b.unreadable, b.missing).result === true,
    };
  }

  // an over-the-limit item or a 24-hour report on file
  const row = await rowFor(issueKey);
  if (!row) return { item: null };
  const [permit, status, month] = await Promise.all([loadPermit(item.npdes), liveStatus([issueKey]), itemsFor(item.npdes, item.month)]);
  const report = month.find((i) => i.kind === 'report');
  const locked = report ? await signedOff(item.npdes, item.month) : false;
  const view = itemView(row, status.get(issueKey), permit ? monthRows(permit, item.month) : [], await namesFor([row]));
  return { item, causes: CAUSES, monthText, today: today(), locked, reportKey: report ? report.issue_key : '',
    [item.kind === 'over' ? 'investigation' : 'report24h']: view };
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
  let item = await getIssueProperty(key, ITEM_PROP);
  // a deleted item: its record lives on in Outfall's table, written from the monthly report
  const gone = !item && key !== contextKey && (await issueGone(key));
  if (gone) {
    const row = await itemByKey(key);
    item = row && row.kind === kind ? { kind, npdes: row.npdes, month: row.month, outfall: row.outfall, parameter: row.parameter } : null;
  }
  if (!item || item.kind !== kind) throw new Error(`${key} is not ${words}.`);
  if (key !== contextKey) {
    const from = await getIssueProperty(contextKey, ITEM_PROP);
    if (!from || from.kind !== 'report') throw new Error(`Open ${key} itself to change it.`);
    if (from.npdes !== item.npdes || from.month !== item.month) {
      throw new Error(`${key} belongs to ${item.npdes} ${monthLabel(monthIndex(item.month))}, not to this monthly report (${from.npdes} ${monthLabel(monthIndex(from.month))}).`);
    }
  }
  const issue = await get(route`/rest/api/3/issue/${gone ? contextKey : key}?fields=project`);
  await requireProject(accountId, issue.fields.project.id, ['EDIT_ISSUES'], what);
  if (await signedOff(item.npdes, item.month)) {
    throw new Error(`${monthLabel(monthIndex(item.month))} is signed off, so its record is locked.`);
  }
  // a moved item's row takes its new key first, so the cause or record reaches the sign-off guard
  if (!gone && !(await rowFor(key))) throw new Error(`Outfall has no record of ${key}. Add the month again from the permit page.`);
  return { key, item, gone };
}

/**
 * Outfall's row for a work item, found by key or, when the item was moved or its project re-keyed,
 * by its issue id (and the row then takes the new key). @param {string} key
 */
async function rowFor(key) {
  const row = await itemByKey(key);
  if (row) return row;
  const issue = await get(route`/rest/api/3/issue/${key}?fields=summary`).catch(() => null);
  if (!issue?.id) return null;
  await rekey(String(issue.id), issue.key || key);
  return itemByKey(issue.key || key);
}

/** Has this work item been deleted from Jira? Only a 404 says so. @param {string} key */
async function issueGone(key) {
  try {
    await get(route`/rest/api/3/issue/${key}?fields=summary`);
    return false;
  } catch (e) {
    if (/** @type {any} */ (e).status === 404) return true;
    throw e;
  }
}

/**
 * @param {string} contextKey @param {string} cause @param {string} accountId @param {string} [note]
 * @param {string} [targetKey] another over-the-limit item of the same month, when saved from the monthly report
 */
export async function setCause(contextKey, cause, accountId, note = '', targetKey = undefined) {
  checkCause(cause);
  const text = checkNote(note);
  const { key, item, gone } = await writableItem(contextKey, targetKey, 'over', accountId, 'record a cause');
  const next = { ...item, cause, note: text, causeBy: accountId, causeAt: new Date().toISOString() };
  if (!gone) await setIssueProperty(key, ITEM_PROP, next);
  await saveCause(key, cause, text, accountId);
  await appendAudit('cause', item.npdes, { key, month: item.month, cause, note: text, by: accountId, from: contextKey });
  const opened24h = cause === UPSET ? await open24hForUpsets([item], loadPermit) : [];
  return { ...next, opened24h };
}

/**
 * One cause and note for several over-the-limit items of the monthly report at once. Every item
 * is checked before any is written, so a refusal leaves nothing half-saved.
 * @param {string} reportKey the monthly report whose panel is open
 * @param {string[]} keys
 * @param {string} cause @param {string} note @param {string} accountId
 */
export async function setCauses(reportKey, keys, cause, note, accountId) {
  checkCause(cause);
  const text = checkNote(note);
  const list = [...new Set((Array.isArray(keys) ? keys : []).map((k) => String(k).trim().toUpperCase()).filter(Boolean))];
  if (!list.length) throw new Error('Tick at least one item.');
  if (list.length > 50) throw new Error('Tick at most 50 items at a time.');
  const targets = [];
  for (const k of list) {
    if (k === reportKey) throw new Error(`${k} is the monthly report itself.`);
    targets.push(await writableItem(reportKey, k, 'over', accountId, 'record a cause'));
  }
  const at = new Date().toISOString();
  for (const { key, item, gone } of targets) {
    if (!gone) await setIssueProperty(key, ITEM_PROP, { ...item, cause, note: text, causeBy: accountId, causeAt: at });
    await saveCause(key, cause, text, accountId);
  }
  const first = targets[0].item;
  await appendAudit('cause', first.npdes, { keys: list, month: first.month, cause, note: text, by: accountId, from: reportKey });
  const opened24h = cause === UPSET ? await open24hForUpsets(targets.map((t) => t.item), loadPermit) : [];
  return { saved: list, cause, note: text, opened24h };
}

/**
 * @param {string} contextKey
 * @param {{ phonedOn?: string, writtenOn?: string, reference?: string }} input
 * @param {string} accountId
 * @param {string} [targetKey] a 24-hour report of the same month, when saved from the monthly report
 */
export async function set24h(contextKey, input, accountId, targetKey = undefined) {
  const { key, item, gone } = await writableItem(contextKey, targetKey, '24h', accountId, 'record the 24-hour report');
  const rec = check24hRecord(input, { month: item.month, today: today() });
  const next = { ...item, ...rec, recordBy: accountId, recordAt: new Date().toISOString() };
  if (!gone) await setIssueProperty(key, ITEM_PROP, next);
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
