// When a monthly-report item reaches Done (the guard let it through), write the certification
// packet: to Confluence when Outfall is installed there, and always as a property the Jira panel
// turns into a download.
import { asApp, route } from '@forge/api';
import { getIssueProperty, setIssueProperty, post, adf } from '../jira/jira-rest.js';
import { isLocked as isLockedRow, itemById, itemByKey, itemsFor, liveStatus, setSigned } from '../tracking/item-store.js';
import { ITEM_PROP } from '../tracking/sync-items.js';
import { loadPermit } from '../permits/store.js';
import { statusOf } from '../permits/status.js';
import { appendAudit } from './audit.js';
import { blockers, blockerList, decide } from './signoff-guard.js';
import { packetData, packetStorage } from './packet.js';
import { packetSpace } from './packet-space.js';

export const PACKET_PROP = 'outfall.packet';

/** Work items Outfall opened for a permit-month, with live status from Jira. */
export async function monthItems(project, npdes, month) {
  const rows = await itemsFor(npdes, month);
  const status = await liveStatus(rows.map((r) => r.issue_key));
  return rows.map((r) => {
    const st = status.get(r.issue_key) || {};
    return { key: r.issue_key, kind: r.kind, cause: r.cause || '', note: r.note || '', causeBy: r.cause_by || '',
      causeAt: r.cause_ms ? new Date(Number(r.cause_ms)).toISOString() : '',
      phonedOn: r.phoned_on || '', writtenOn: r.written_on || '', reference: r.report_ref || '', recordBy: r.report_by || '',
      summary: st.summary || '', status: st.status || '', done: Boolean(st.done) };
  });
}

/** @param {string} accountId */
export async function displayName(accountId) {
  if (!accountId) return '';
  try {
    const r = await asApp().requestJira(route`/rest/api/3/user?accountId=${accountId}`);
    return r.ok ? (await r.json()).displayName : accountId;
  } catch {
    return accountId;
  }
}

/**
 * Build the packet for a report item (also used by the panel's download).
 * @param {string} issueKey
 * @param {{ signedBy?: string, auditHash?: string }} [extra]
 */
export async function buildPacket(issueKey, extra = {}) {
  const item = await getIssueProperty(issueKey, ITEM_PROP);
  if (!item || item.kind !== 'report') return null;
  const permit = await loadPermit(item.npdes);
  const items = (await monthItems(issueKey.split('-')[0], item.npdes, item.month)).filter((i) => i.key !== issueKey);
  // who chose each cause and who filed each 24-hour record, by name
  const ids = [...new Set(items.flatMap((i) => [i.causeBy, i.recordBy]).filter(Boolean))];
  const names = new Map(await Promise.all(ids.map(async (id) => [id, await displayName(id)])));
  for (const i of items) {
    if (i.causeBy) i.causeBy = names.get(i.causeBy) || i.causeBy;
    if (i.recordBy) i.recordBy = names.get(i.recordBy) || i.recordBy;
  }
  const saved = (await getIssueProperty(issueKey, PACKET_PROP)) || {};
  return packetData(permit, item.month, {
    items, signedBy: extra.signedBy || saved.signedBy || '', signedAt: saved.signedAt || new Date().toISOString(),
    auditHash: extra.auditHash || saved.auditHash || '', monthsToFlag: statusOf(permit, item.month).monthsToFlag,
  });
}

/**
 * Write the packet to Confluence: one page per monthly report, in the space chosen in Outfall settings.
 * Signing off again updates that page rather than adding another. Null when Outfall is not in Confluence.
 * A failed update of a page that is still there keeps that page (marked notUpdated) rather than
 * writing a second one.
 * @param {any} data @param {{ id?: string, url?: string } | null | undefined} previous the page written at an earlier sign-off
 * @param {(path: any, init?: any) => Promise<any>} [request]
 * @param {() => Promise<{ id: string } | null>} [spaceOf]
 */
export async function writeConfluence(data, previous, request = (path, init) => asApp().requestConfluence(path, init), spaceOf = packetSpace) {
  const body = { representation: 'storage', value: packetStorage(data) };
  const json = { 'Content-Type': 'application/json', Accept: 'application/json' };
  const link = (page) => ({ id: String(page.id), url: `${page._links?.base || ''}${page._links?.webui || ''}` });
  if (previous?.id) {
    const cur = await request(route`/wiki/api/v2/pages/${previous.id}`);
    // a page Confluence couldn't be asked about just now is not known to be gone: keep it
    if (!cur.ok && cur.status !== 404) { console.log(`confluence read ${cur.status}`); return { ...previous, notUpdated: true }; }
    // only a live page is updated; one a user binned or archived is left there and a new page is written instead
    const page = cur.ok ? await cur.json() : null;
    if (page?.status === 'current') {
      const r = await request(route`/wiki/api/v2/pages/${previous.id}`, {
        method: 'PUT', headers: json,
        body: JSON.stringify({ id: String(previous.id), status: 'current', title: page.title, body, version: { number: (page.version?.number || 1) + 1, message: 'Signed off again' } }),
      });
      if (r.ok) return link(await r.json());
      console.log(`confluence update ${r.status} ${(await r.text()).slice(0, 200)}`);
      return { ...previous, notUpdated: true };
    }
  }
  const space = await spaceOf();
  if (!space) return null;
  const create = (title) => request(route`/wiki/api/v2/pages`, {
    method: 'POST', headers: json, body: JSON.stringify({ spaceId: space.id, status: 'current', title, body }),
  });
  let r = await create(data.title);
  // a page with this title already exists in the space (an earlier install wrote it): keep both, dated
  if (r.status === 400 || r.status === 409) r = await create(`${data.title} · ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`);
  if (!r.ok) { console.log(`confluence page ${r.status} ${(await r.text()).slice(0, 300)}`); return null; }
  return link(await r.json());
}

/**
 * The sign-off record kept on the report. Written before the Confluence page, it carries the earlier
 * page forward, so a failed write leaves the next sign-off able to update that page, not add another.
 * @param {{ signedBy: string, signedAt: string, auditHash: string }} sign @param {{ id?: string } | null} page
 */
export function packetRecord(sign, page) {
  return page ? { ...sign, page } : { ...sign };
}

/** Trigger handler for avi:jira:updated:issue. */
export async function onIssueUpdated(event) {
  const moved = (event.changelog?.items || []).find((i) => i.field === 'status');
  if (!moved) return;
  const key = event.issue?.key;
  const cat = event.issue?.fields?.status?.statusCategory?.key;
  if (!key) return;
  const item = await getIssueProperty(key, ITEM_PROP);
  if (!item || item.kind !== 'report') return;
  if (cat !== 'done') {
    // a signed-off report moved back out of Done is reopened: its record can be corrected and signed again
    const row = await itemByKey(key);
    const packet = await getIssueProperty(key, PACKET_PROP).catch(() => null);
    if (row && isLockedRow(row, packet)) {
      await setSigned(key, 0);
      await appendAudit('reopened', item.npdes, { key, month: item.month, by: event.atlassianId });
    }
    return;
  }
  // the validator should have stopped an unready report, but a transition added later, or a workflow
  // without the check, can reach Done around it: check again before certifying anything
  let held = null;
  try {
    // found by key, or by issue id after a move or re-key; a report Outfall has no record of is never certified
    const row = (await itemByKey(key)) || (event.issue?.id ? await itemById(String(event.issue.id)) : null);
    const b = row && row.kind === 'report' ? await blockers(row.issue_key, row) : null;
    if (!b) held = [`Outfall has no record of ${key} as this month's report (was it moved or created by hand?)`];
    else {
      const d = decide(b.reports24h, b.noCause, b.unreadable, b.missing);
      if (!d.result) held = blockerList(b.reports24h, b.noCause, b.unreadable, b.missing);
    }
  } catch (e) {
    held = [`Outfall couldn't read this month's record (${String(e).slice(0, 80)})`];
  }
  if (held) {
    await appendAudit('signoff-held', item.npdes, { key, month: item.month, by: event.atlassianId, held });
    await post(route`/rest/api/3/issue/${key}/comment`, {
      body: adf([
        'This report reached Done without passing Outfall\'s sign-off check, so no certification packet was written.',
        `Still to do: ${held.join('; ')}.`,
        'Move the report back, finish these on its Outfall panel, then move it to Done again.',
      ]),
    });
    return;
  }
  const previous = (await getIssueProperty(key, PACKET_PROP).catch(() => null))?.page || null;
  const signedBy = await displayName(event.atlassianId);
  const audit = await appendAudit('signoff', item.npdes, { key, month: item.month, by: event.atlassianId });
  const signedAt = new Date().toISOString();
  await setIssueProperty(key, PACKET_PROP, packetRecord({ signedBy, signedAt, auditHash: audit.hash }, previous));
  const data = await buildPacket(key, { signedBy, auditHash: audit.hash });
  const written = await writeConfluence(data, previous);
  // a write that failed keeps the earlier page, so the next sign-off updates it rather than adding another
  const { notUpdated, ...page } = written || previous || {};
  await setIssueProperty(key, PACKET_PROP, packetRecord({ signedBy, signedAt, auditHash: audit.hash }, page.id ? page : null));
  const ok = Boolean(written && !notUpdated);
  await setSigned(key, Date.parse(signedAt));
  await appendAudit('packet', item.npdes, { key, month: item.month, confluence: ok ? page.id : null });
  await post(route`/rest/api/3/issue/${key}/comment`, {
    body: adf([
      `Signed off. Certification packet for ${data.monthLabel}: ${data.rows.length} values, ${data.overCount} over a limit, ${data.reports24h.length} 24-hour report(s) on file, ${data.causes.length} cause(s) recorded.`,
      ok ? `Confluence page: ${page.url}` : `${page.id ? `The Confluence page ${page.url} could not be updated this time. ` : ''}Download the packet from the Outfall panel on this work item.`,
      `Audit-chain hash: ${audit.hash}`,
    ]),
  });
}
