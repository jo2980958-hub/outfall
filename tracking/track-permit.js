// "Track this permit in Jira": a project for the permit, one work item per outfall, and the
// sign-off guard on the project's workflow.
import { route } from '@forge/api';
import { sql } from '@forge/sql';
import { get, post, adf } from '../jira/jira-rest.js';
import { attachGuard } from '../guard/attach-guard.js';
import { loadPermit } from '../permits/store.js';
import { statusOf } from '../permits/status.js';
import { titleCase, pollutantName, monthsPhrase } from '../strip/words.js';
import { appendAudit } from '../guard/audit.js';
import { syncOutfallItems } from './sync-items.js';
import { forgetPermit } from './item-store.js';
import { requireJiraAdmin } from '../jira/permissions.js';

const TEMPLATE = 'com.atlassian.jira-core-project-templates:jira-core-simplified-task-tracking';

/** Project key from the permit id: state letters plus the last five digits ("PA26239"). @param {string} npdes */
export function projectKeyFor(npdes) {
  return `${npdes.slice(0, 2)}${npdes.slice(-5)}`.toUpperCase();
}

/** @param {string} npdes */
export async function trackedRow(npdes) {
  return (await sql.prepare('SELECT * FROM tracked WHERE npdes = ?').bindParams(npdes).execute()).rows[0] || null;
}

/**
 * @param {string} npdes
 * @param {string} accountId the person pressing the button (becomes project lead)
 * @param {string[]} [list24h] pollutant codes the permit lists for 24-hour reporting
 */
export async function trackPermit(npdes, accountId, list24h = []) {
  const existing = await trackedRow(npdes);
  if (existing) {
    // the project was deleted in Jira: forget the old tracking so the permit can be tracked again
    let gone = false;
    try {
      await get(route`/rest/api/3/project/${String(existing.project_id)}`);
    } catch (e) {
      if (/** @type {any} */ (e).status !== 404) throw e;
      gone = true;
    }
    if (!gone) return { projectKey: existing.project_key, already: true };
    await requireJiraAdmin(accountId);
    await forgetPermit(npdes);
    await sql.prepare('DELETE FROM tracked WHERE npdes = ?').bindParams(npdes).execute();
  }
  const permit = await loadPermit(npdes);
  if (!permit) throw new Error(`${npdes} is not in Outfall's records.`);
  await requireJiraAdmin(accountId);
  const codes = new Set(permit.limits.map((l) => l.parameter));
  const bad = (Array.isArray(list24h) ? list24h : []).filter((c) => !codes.has(c));
  if (!Array.isArray(list24h) || bad.length) throw new Error(`The 24-hour list names pollutants ${npdes} has no limit for (${bad.join(', ')}).`);
  const key = projectKeyFor(npdes);
  let project;
  try {
    project = await get(route`/rest/api/3/project/${key}`);
  } catch (e) {
    // only "no such project" means create one; any other error stops here
    if (/** @type {any} */ (e).status !== 404) throw e;
    const name = `Outfall ${npdes} · ${titleCase(permit.name)}`.slice(0, 80);
    await post(route`/rest/api/3/project`, {
      key, name, projectTypeKey: 'business', projectTemplateKey: TEMPLATE, leadAccountId: accountId, assigneeType: 'UNASSIGNED',
      description: `Monthly reports, over-the-limit investigations and 24-hour reports for NPDES permit ${npdes}. Created by Outfall.`,
    });
    project = await get(route`/rest/api/3/project/${key}`);
  }
  const task = project.issueTypes.find((t) => !t.subtask && /task/i.test(t.name)) || project.issueTypes.find((t) => !t.subtask);
  const guard = await attachGuard(project.id, task.id);
  await sql.prepare('REPLACE INTO tracked (npdes, project_key, project_id, outfall_issue, list24h, created_ms) VALUES (?, ?, ?, ?, ?, ?)')
    .bindParams(npdes, key, project.id, task.id, JSON.stringify(list24h), Date.now()).execute();
  const items = await syncOutfallItems(npdes, permit);
  await appendAudit('track', npdes, { projectKey: key, guard, items: items.map((i) => i.key) });
  return { projectKey: key, projectId: project.id, guard, items };
}

/** Summary line for an outfall work item. */
export function outfallSummary(permit, outfall) {
  return `Outfall ${outfall} · ${titleCase(permit.name)} · ${permit.npdes}`;
}

export { statusOf, pollutantName, monthsPhrase, adf };
