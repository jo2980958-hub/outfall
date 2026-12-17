// Put Outfall's sign-off guard on the "Done" transition of a project's workflow, as the app.
// Jira needs the workflow's current version in the update, or it answers 409.
import { route } from '@forge/api';
import { post, extensionKey } from '../jira/jira-rest.js';

export const GUARD_MODULE = 'signoff-guard';

/**
 * @param {string} projectId
 * @param {string} issueTypeId
 * @returns {Promise<{ workflow: string, transition: string, already: boolean }>}
 */
export async function attachGuard(projectId, issueTypeId) {
  const found = await post(route`/rest/api/3/workflows`, { projectAndIssueTypes: [{ projectId, issueTypeId }] });
  const wf = found.workflows?.[0];
  if (!wf) throw new Error('No workflow found for the project');
  const doneRefs = new Set((found.statuses || []).filter((s) => s.statusCategory === 'DONE').map((s) => s.statusReference));
  const key = extensionKey(GUARD_MODULE);
  let target = null;
  let changed = false;
  for (const t of wf.transitions) {
    if (!doneRefs.has(t.toStatusReference) || t.type === 'INITIAL') continue;
    target = t;
    const before = t.validators || [];
    // another Outfall environment's guard (same module, other extension key) disappears when that
    // install is removed, and Jira then fails the transition with "couldn't find validator": drop it
    const kept = before.filter((v) => v.parameters?.key === key || !String(v.parameters?.key || '').endsWith(`/static/${GUARD_MODULE}`));
    if (!kept.some((v) => v.parameters?.key === key)) kept.push({ ruleKey: 'forge:expression-validator', parameters: { key, config: '{}' } });
    if (kept.length !== before.length || kept.some((v, i) => v !== before[i])) changed = true;
    t.validators = kept;
  }
  if (!target) throw new Error('The workflow has no transition into a done status');
  if (changed) {
    await post(route`/rest/api/3/workflows/update`, {
      statuses: found.statuses.map((s) => ({ id: s.id, name: s.name, statusCategory: s.statusCategory, statusReference: s.statusReference })),
      workflows: [{ id: wf.id, version: wf.version, name: wf.name, statuses: wf.statuses, transitions: wf.transitions }],
    });
  }
  const already = !changed;
  return { workflow: wf.name, transition: target.name, already };
}

/**
 * The sign-off check must be on the workflow before a month's work opens: if Outfall can't attach
 * it, nothing is added and the person is told why, rather than Done going through unchecked.
 * @param {{ project_id: string, project_key: string, outfall_issue: string }} tracked
 * @param {typeof attachGuard} [attach]
 */
export async function requireGuard(tracked, attach = attachGuard) {
  try {
    return await attach(tracked.project_id, tracked.outfall_issue);
  } catch (e) {
    const why = String(/** @type {any} */ (e)?.message || e).slice(0, 200);
    throw new Error(`Outfall couldn't put its sign-off check on the ${tracked.project_key} workflow (${why}), so it hasn't added the month: `
      + 'without the check, moving the monthly report to Done would not be checked. Try again in a minute; if it keeps failing, ask a Jira admin to look at that workflow.');
  }
}
