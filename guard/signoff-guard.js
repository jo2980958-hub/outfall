// The sign-off guard: a Jira workflow validator on the transition into Done. It only acts on
// Outfall's monthly-report items, and refuses sign-off while a 24-hour report on file for that
// month is incomplete or still open, or a value over its limit has no recorded cause and note.
import { itemByKey, itemsFor, liveStatus } from '../tracking/item-store.js';
import { decide } from './signoff-rules.js';

export { decide, blockerList } from './signoff-rules.js';

/**
 * What blocks a monthly report's sign-off, read from Outfall's own record and Jira's live status.
 * @param {string} key monthly report work item
 */
export async function blockers(key) {
  const item = await itemByKey(key);
  if (!item || item.kind !== 'report') return null;
  const items = (await itemsFor(item.npdes, item.month)).filter((i) => i.issue_key !== key);
  const h24 = items.filter((i) => i.kind === '24h');
  const status = await liveStatus(items.map((i) => i.issue_key));
  // a deleted work item no longer blocks anything
  const reports24h = h24.filter((i) => status.get(i.issue_key)?.status !== 'Deleted').map((i) => ({ key: i.issue_key, done: Boolean(status.get(i.issue_key)?.done),
    phonedOn: i.phoned_on || '', writtenOn: i.written_on || '', reference: i.report_ref || '' }));
  const noCause = items.filter((i) => i.kind === 'over' && !(i.cause && i.note) && status.get(i.issue_key)?.status !== 'Deleted').map((i) => ({ key: i.issue_key }));
  return { item, items, status, reports24h, noCause };
}

/** @param {{ issue?: { key?: string } }} args */
export async function signoffGuard(args) {
  const key = args.issue?.key;
  if (!key) return { result: true };
  const b = await blockers(key);
  if (!b) return { result: true };
  return decide(b.reports24h, b.noCause);
}
