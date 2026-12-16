// The sign-off guard: a Jira workflow validator on the transition into Done. It only acts on
// Outfall's monthly-report items, and refuses sign-off while a 24-hour report for that month is
// open or a value over its limit has no recorded cause.
import { itemByKey, itemsFor, liveStatus } from '../tracking/item-store.js';

/**
 * Pure decision from what the searches found. Exported for tests.
 * @param {{ key: string }[]} open24h
 * @param {{ key: string }[]} noCause
 */
export function decide(open24h, noCause) {
  if (!open24h.length && !noCause.length) return { result: true };
  const parts = [];
  if (open24h.length) parts.push(`24-hour report ${open24h.map((i) => i.key).join(', ')} is still open (40 CFR 122.41(l)(6))`);
  if (noCause.length) parts.push(`${noCause.map((i) => i.key).join(', ')} ${noCause.length === 1 ? 'has' : 'have'} no recorded cause`);
  return { result: false, errorMessage: `Outfall: sign-off refused. ${parts.join('; ')}.` };
}

/**
 * What blocks a monthly report's sign-off, read from Outfall's own record and Jira's live status.
 * @param {string} key monthly report work item
 */
export async function blockers(key) {
  const item = await itemByKey(key);
  if (!item || item.kind !== 'report') return null;
  const items = (await itemsFor(item.npdes, item.month)).filter((i) => i.issue_key !== key);
  const h24 = items.filter((i) => i.kind === '24h');
  const status = await liveStatus(h24.map((i) => i.issue_key));
  const open24h = h24.filter((i) => !status.get(i.issue_key)?.done).map((i) => ({ key: i.issue_key }));
  const noCause = items.filter((i) => i.kind === 'over' && !i.cause).map((i) => ({ key: i.issue_key }));
  return { item, open24h, noCause };
}

/** @param {{ issue?: { key?: string } }} args */
export async function signoffGuard(args) {
  const key = args.issue?.key;
  if (!key) return { result: true };
  const b = await blockers(key);
  if (!b) return { result: true };
  return decide(b.open24h, b.noCause);
}
