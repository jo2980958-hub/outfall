// Outfall's record of the Jira work items it opened, per permit and month, in Forge SQL.
import { route } from '@forge/api';
import { sql } from '@forge/sql';
import { get } from '../jira/jira-rest.js';

/**
 * @param {{ key: string, id: string, npdes: string, month: string, kind: string, parameter?: string, outfall?: string }[]} items
 */
export async function recordItems(items) {
  for (const i of items) {
    await sql.prepare('REPLACE INTO month_item (issue_key, issue_id, npdes, month, kind, parameter, outfall, cause, note, cause_by, cause_ms, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?)')
      .bindParams(i.key, String(i.id), i.npdes, i.month || '', i.kind, i.parameter || '', i.outfall || '', Date.now()).execute();
  }
}

/** @param {string} npdes @param {string} month */
export async function itemsFor(npdes, month) {
  return (await sql.prepare('SELECT * FROM month_item WHERE npdes = ? AND month = ? ORDER BY created_ms, issue_key').bindParams(npdes, month).execute()).rows;
}

/** @param {string} npdes */
export async function outfallItems(npdes) {
  return (await sql.prepare("SELECT * FROM month_item WHERE npdes = ? AND kind = 'outfall' ORDER BY outfall").bindParams(npdes).execute()).rows;
}

/** @param {string} key */
export async function itemByKey(key) {
  return (await sql.prepare('SELECT * FROM month_item WHERE issue_key = ?').bindParams(key).execute()).rows[0] || null;
}

/** @param {string} key @param {string} cause @param {string} note @param {string} by */
export async function saveCause(key, cause, note, by) {
  await sql.prepare('UPDATE month_item SET cause = ?, note = ?, cause_by = ?, cause_ms = ? WHERE issue_key = ?').bindParams(cause, note, by, Date.now(), key).execute();
}

/** @param {string} npdes */
export async function forgetPermit(npdes) {
  await sql.prepare('DELETE FROM month_item WHERE npdes = ?').bindParams(npdes).execute();
}

/**
 * Live status of work items straight from Jira (no search index involved).
 * @param {string[]} keys
 * @returns {Promise<Map<string, { summary: string, status: string, done: boolean, duedate: string | null }>>}
 */
export async function liveStatus(keys) {
  const out = new Map();
  await Promise.all(keys.map(async (k) => {
    try {
      const i = await get(route`/rest/api/3/issue/${k}?fields=summary,status,duedate`);
      out.set(k, { summary: i.fields.summary, status: i.fields.status?.name || '', done: i.fields.status?.statusCategory?.key === 'done', duedate: i.fields.duedate || null });
    } catch (e) {
      // a deleted work item no longer blocks anything
      out.set(k, { summary: '(deleted)', status: 'Deleted', done: true, duedate: null });
    }
  }));
  return out;
}
