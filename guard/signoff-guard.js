// The sign-off guard: a Jira workflow validator on the transition into Done. It only acts on
// Outfall's monthly-report items, and refuses sign-off while a 24-hour report for that month is
// open or a value over its limit has no recorded cause.
import { getIssueProperty, search } from '../jira/jira-rest.js';
import { ITEM_PROP } from '../tracking/sync-items.js';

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

/** @param {{ issue?: { key?: string } }} args */
export async function signoffGuard(args) {
  const key = args.issue?.key;
  if (!key) return { result: true };
  const item = await getIssueProperty(key, ITEM_PROP);
  if (!item || item.kind !== 'report') return { result: true };
  const project = key.split('-')[0];
  const scope = `project = ${project} AND issue.property[${ITEM_PROP}].npdes = "${item.npdes}" AND issue.property[${ITEM_PROP}].month = "${item.month}"`;
  const open24h = await search(`${scope} AND issue.property[${ITEM_PROP}].kind = "24h" AND statusCategory != Done`, ['summary']);
  const noCause = await search(`${scope} AND issue.property[${ITEM_PROP}].kind = "over" AND issue.property[${ITEM_PROP}].cause IS EMPTY`, ['summary']);
  return decide(open24h, noCause);
}
