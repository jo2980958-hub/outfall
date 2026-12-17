// The sign-off guard: a Jira workflow validator on the transition into Done. It only acts on
// Outfall's monthly-report items, and refuses sign-off while a 24-hour report on file for that
// month is incomplete or still open, or a value over its limit has no recorded cause and note.
import { itemByKey, itemsFor, liveStatus } from '../tracking/item-store.js';
import { decide, guardInputs } from './signoff-rules.js';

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
  const { reports24h, noCause, unreadable } = guardInputs(items, status);
  return { item, items, status, reports24h, noCause, unreadable };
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
  return decide(b.reports24h, b.noCause, b.unreadable);
}
