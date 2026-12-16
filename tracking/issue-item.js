// What the Outfall panel on a work item needs, and the one edit it makes (the cause).
import { getIssueProperty, setIssueProperty } from '../jira/jira-rest.js';
import { ITEM_PROP, STATUS_PROP } from './sync-items.js';
import { PACKET_PROP, buildPacket } from '../guard/on-signoff.js';
import { packetHtml } from '../guard/packet.js';
import { appendAudit, auditFor } from '../guard/audit.js';
import { signoffGuard } from '../guard/signoff-guard.js';
import { requireProject } from '../jira/permissions.js';
import { saveCause } from './item-store.js';
import { get } from '../jira/jira-rest.js';
import { route } from '@forge/api';

export const CAUSES = [
  'Treatment upset',
  'Equipment or power failure',
  'Storm or high inflow',
  'Industrial user discharge',
  'Sampling or lab error',
  'Limit changed this month',
  'Under investigation',
];

/** @param {string} issueKey */
export async function issueItem(issueKey) {
  const item = await getIssueProperty(issueKey, ITEM_PROP);
  if (!item) return { item: null };
  const status = item.kind === 'outfall' ? await getIssueProperty(issueKey, STATUS_PROP) : null;
  const packet = item.kind === 'report' ? await getIssueProperty(issueKey, PACKET_PROP) : null;
  const guard = item.kind === 'report' && !packet ? await signoffGuard({ issue: { key: issueKey } }) : null;
  return { item, status, packet, guard, causes: CAUSES };
}

/** @param {string} issueKey @param {string} cause @param {string} accountId @param {string} [note] */
export async function setCause(issueKey, cause, accountId, note = '') {
  if (!CAUSES.includes(cause)) throw new Error('Pick one of the listed causes.');
  const item = await getIssueProperty(issueKey, ITEM_PROP);
  if (!item || item.kind !== 'over') throw new Error(`${issueKey} is not an over-the-limit item.`);
  const text = String(note || '').trim();
  if (text.length < 5) throw new Error('Add a short note on what happened (a few words is enough).');
  if (text.length > 500) throw new Error('Keep the note under 500 characters.');
  const issue = await get(route`/rest/api/3/issue/${issueKey}?fields=project`);
  await requireProject(accountId, issue.fields.project.id, ['EDIT_ISSUES'], 'record a cause');
  const next = { ...item, cause, note: text, causeBy: accountId, causeAt: new Date().toISOString() };
  await setIssueProperty(issueKey, ITEM_PROP, next);
  await saveCause(issueKey, cause, text, accountId);
  await appendAudit('cause', item.npdes, { key: issueKey, month: item.month, cause, note: text, by: accountId });
  return next;
}

/** @param {string} issueKey */
export async function packetDownload(issueKey) {
  const d = await buildPacket(issueKey);
  if (!d) return null;
  return { filename: `${d.title.replace(/[^A-Za-z0-9]+/g, '-')}.html`, html: packetHtml(d) };
}

/** The permit's audit trail, for guard/verify.html. @param {string} issueKey */
export async function auditDownload(issueKey) {
  const item = await getIssueProperty(issueKey, ITEM_PROP);
  if (!item) return null;
  const rows = await auditFor(item.npdes);
  return { filename: `outfall-audit-${item.npdes}.json`, json: JSON.stringify(rows, null, 1) };
}
