// The sign-off guard: a Jira workflow validator on the transition into Done. It only acts on
// Outfall's monthly-report items, and refuses sign-off while a 24-hour report on file for that
// month is incomplete or still open, a value over its limit has no recorded cause and note, or a
// value over its limit has no work item at all (Jira refused to create it).
import { sql } from '@forge/sql';
import { itemByKey, itemsFor, liveStatus } from '../tracking/item-store.js';
import { loadPermit } from '../permits/store.js';
import { monthRows } from './packet.js';
import { decide, guardInputs, missingItems, owed24h } from './signoff-rules.js';

export { decide, blockerList } from './signoff-rules.js';

/**
 * What blocks a monthly report's sign-off, read from Outfall's own record and Jira's live status.
 * @param {string} key monthly report work item
 */
export async function blockers(key) {
  const item = await itemByKey(key);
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

/** @param {{ issue?: { key?: string } }} args */
export async function signoffGuard(args) {
  const key = args.issue?.key;
  if (!key) return { result: true };
  let b;
  try {
    b = await blockers(key);
  } catch (e) {
    // fail closed: a guard that cannot read its own record must not let the report through
    console.log(`sign-off guard could not read ${key}: ${e}`);
    return { result: false, errorMessage: `Outfall couldn't read ${key} just now, so it can't confirm this report is ready. Try again in a minute.` };
  }
  if (!b) return { result: true };
  return decide(b.reports24h, b.noCause, b.unreadable, b.missing);
}
