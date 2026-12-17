// Outfall's record of the Jira work items it opened, per permit and month, in Forge SQL.
import { route } from '@forge/api';
import { sql } from '@forge/sql';
import { get } from '../jira/jira-rest.js';
import { migrate } from '../permits/schema.js';
import { failedRead } from '../guard/signoff-rules.js';

// month_item with its 24-hour record, when there is one
const WITH_24H = `SELECT m.*, r.phoned_on, r.written_on, r.reference AS report_ref, r.by_account AS report_by, r.saved_ms AS report_ms
  FROM month_item m LEFT JOIN report_24h r ON r.issue_key = m.issue_key`;

/**
 * @param {{ key: string, id: string, npdes: string, month: string, kind: string, parameter?: string, outfall?: string }[]} items
 */
export async function recordItems(items) {
  await migrate();
  for (const i of items) {
    // a key can come back after a project is deleted and re-created: start its record empty
    await sql.prepare('DELETE FROM report_24h WHERE issue_key = ?').bindParams(i.key).execute();
    await sql.prepare('REPLACE INTO month_item (issue_key, issue_id, npdes, month, kind, parameter, outfall, cause, note, cause_by, cause_ms, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?)')
      .bindParams(i.key, String(i.id), i.npdes, i.month || '', i.kind, i.parameter || '', i.outfall || '', Date.now()).execute();
  }
}

/** @param {string} npdes @param {string} month */
export async function itemsFor(npdes, month) {
  await migrate();
  return (await sql.prepare(`${WITH_24H} WHERE m.npdes = ? AND m.month = ? ORDER BY m.created_ms, m.issue_key`).bindParams(npdes, month).execute()).rows;
}

/** @param {string} npdes */
export async function outfallItems(npdes) {
  return (await sql.prepare("SELECT * FROM month_item WHERE npdes = ? AND kind = 'outfall' ORDER BY outfall").bindParams(npdes).execute()).rows;
}

/** @param {string} key */
export async function itemByKey(key) {
  await migrate();
  return (await sql.prepare(`${WITH_24H} WHERE m.issue_key = ?`).bindParams(key).execute()).rows[0] || null;
}

/** Record a sign-off (ms) or a reopening (0) on a monthly report's row. @param {string} key @param {number} ms */
export async function setSigned(key, ms) {
  await migrate();
  await sql.prepare('UPDATE month_item SET signed_ms = ? WHERE issue_key = ?').bindParams(ms, key).execute();
}

/**
 * Is a monthly report's record locked? Outfall's own table decides; a row from before that column
 * existed falls back to the packet on the work item.
 * @param {{ signed_ms?: number|string|null }} row @param {unknown} packet
 */
export function isLocked(row, packet) {
  if (row && row.signed_ms !== null && row.signed_ms !== undefined) return Number(row.signed_ms) > 0;
  return Boolean(packet);
}

/**
 * A work item moved to another project, or whose project key was renamed, keeps its issue id: point its
 * row (and its 24-hour record) at the new key. @param {string} id @param {string} key
 */
export async function rekey(id, key) {
  await migrate();
  const old = (await sql.prepare('SELECT issue_key FROM month_item WHERE issue_id = ?').bindParams(id).execute()).rows[0];
  if (!old || old.issue_key === key) return;
  await sql.prepare('UPDATE month_item SET issue_key = ? WHERE issue_id = ?').bindParams(key, id).execute();
  await sql.prepare('UPDATE report_24h SET issue_key = ? WHERE issue_key = ?').bindParams(key, old.issue_key).execute();
}

/** Drop the record of a work item that was deleted in Jira. @param {string} key */
export async function forgetItem(key) {
  await sql.prepare('DELETE FROM month_item WHERE issue_key = ?').bindParams(key).execute();
}

/** By Jira's issue id, which survives a project key rename or a move. @param {string} id */
export async function itemById(id) {
  await migrate();
  return (await sql.prepare(`${WITH_24H} WHERE m.issue_id = ?`).bindParams(id).execute()).rows[0] || null;
}

/** @param {string} key @param {string} cause @param {string} note @param {string} by */
export async function saveCause(key, cause, note, by) {
  await sql.prepare('UPDATE month_item SET cause = ?, note = ?, cause_by = ?, cause_ms = ? WHERE issue_key = ?').bindParams(cause, note, by, Date.now(), key).execute();
}

/**
 * The 24-hour report on file. @param {string} key
 * @param {{ phonedOn: string, writtenOn: string, reference: string }} rec @param {string} by
 */
export async function save24h(key, rec, by) {
  await migrate();
  await sql.prepare('REPLACE INTO report_24h (issue_key, phoned_on, written_on, reference, by_account, saved_ms) VALUES (?, ?, ?, ?, ?, ?)')
    .bindParams(key, rec.phonedOn, rec.writtenOn, rec.reference, by, Date.now()).execute();
}

/** @param {string} npdes */
export async function forgetPermit(npdes) {
  await migrate();
  await sql.prepare('DELETE FROM report_24h WHERE issue_key IN (SELECT issue_key FROM month_item WHERE npdes = ?)').bindParams(npdes).execute();
  await sql.prepare('DELETE FROM month_item WHERE npdes = ?').bindParams(npdes).execute();
}

/**
 * Live status of work items straight from Jira (no search index involved).
 * @param {string[]} keys
 * @returns {Promise<Map<string, { summary: string, status: string, done: boolean, duedate: string | null, unreadable?: boolean }>>}
 */
export async function liveStatus(keys) {
  const out = new Map();
  await Promise.all(keys.map(async (k) => {
    try {
      const i = await get(route`/rest/api/3/issue/${k}?fields=summary,status,duedate`);
      out.set(k, { summary: i.fields.summary, status: i.fields.status?.name || '', done: i.fields.status?.statusCategory?.key === 'done', duedate: i.fields.duedate || null });
    } catch (e) {
      // only a 404 is a deleted item; any other failure is recorded as unreadable, not done
      out.set(k, failedRead(e));
    }
  }));
  return out;
}
