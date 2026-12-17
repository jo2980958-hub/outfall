// The sign-off guard: a Jira workflow validator on the transition into Done. It only acts on
// Outfall's monthly-report items, and refuses sign-off while a 24-hour report on file for that
// month is incomplete or still open, a value over its limit has no recorded cause and note, or a
// value over its limit has no work item at all (Jira refused to create it).
import { sql } from '@forge/sql';
import { itemById, itemByKey, itemsFor, liveStatus } from '../tracking/item-store.js';
import { getIssueProperty } from '../jira/jira-rest.js';
import { ITEM_PROP } from '../tracking/sync-items.js';
import { loadPermit } from '../permits/store.js';
import { monthRows } from './packet.js';
import { decide, guardInputs, guardRoute, missingItems, owed24h } from './signoff-rules.js';

export { decide, blockerList } from './signoff-rules.js';

/**
 * What blocks a monthly report's sign-off, read from Outfall's own record and Jira's live status.
 * @param {string} key monthly report work item
 */
export async function blockers(key, row = undefined) {
  const item = row === undefined ? await itemByKey(key) : row;
  if (!item || item.kind !== 'report') return null;
  const items = (await itemsFor(item.npdes, item.month)).filter((i) => i.issue_key !== key);
  const status = await liveStatus(items.map((i) => i.issue_key));
  // every value over its limit must have its item, even when Jira refused to create one, and every
  // 24-hour report owed (a listed maximum broken, or an upset) must be on file
  const [permit, tracked] = await Promise.all([loadPermit(item.npdes),
    sql.prepare('SELECT list24h FROM tracked WHERE npdes = ?').bindParams(item.npdes).execute()]);
  if (!permit) throw new Error(`${item.npdes} is not in Outfall's records`);
  const rows = monthRows(permit, item.month);
  const list24h = JSON.parse(tracked.rows[0]?.list24h || '[]');
  const owed = owed24h(rows, items, list24h);
  const { reports24h, noCause, unreadable } = guardInputs(items, status, owed);
  const missing = missingItems(rows, items, list24h);
  return { item, items, status, reports24h, noCause, unreadable, missing, owed };
}

/** @param {{ issue?: { key?: string, id?: string|number } }} args */
export async function signoffGuard(args) {
  const key = args.issue?.key;
  if (!key) return { result: true };
  const id = args.issue?.id ? String(args.issue.id) : null;
  let prop = null, propFailed = false, row = null, sqlFailed = false;
  try { prop = await getIssueProperty(key, ITEM_PROP); } catch { propFailed = true; }
  try { row = (await itemByKey(key)) || (id ? await itemById(id) : null); } catch { sqlFailed = true; }
  const route = guardRoute({ rowKind: row?.kind ?? null, sqlFailed, propKind: prop?.kind ?? null, propFailed });
  if (route === 'pass') return { result: true };
  if (route === 'missing') {
    return { result: false, errorMessage: `Outfall has no record of ${key} as a monthly report, so it can't confirm the report is ready. Add the month again from the permit page, then try again.` };
  }
  let b;
  try {
    if (route === 'unreadable') throw new Error('item record unreadable');
    b = await blockers(row.issue_key, row);
  } catch (e) {
    // fail closed: a guard that cannot read its own record must not let the report through
    console.log(`sign-off guard could not read ${key}: ${e}`);
    return { result: false, errorMessage: `Outfall couldn't read ${key} just now, so it can't confirm this report is ready. Try again in a minute.` };
  }
  if (!b) return { result: true };
  return decide(b.reports24h, b.noCause, b.unreadable, b.missing);
}
