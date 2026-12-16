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
  let already = false;
  for (const t of wf.transitions) {
    if (!doneRefs.has(t.toStatusReference) || t.type === 'INITIAL') continue;
    target = t;
    t.validators = t.validators || [];
    if (t.validators.some((v) => v.parameters?.key === key)) { already = true; continue; }
    t.validators.push({ ruleKey: 'forge:expression-validator', parameters: { key, config: '{}' } });
  }
  if (!target) throw new Error('The workflow has no transition into a done status');
  if (!already) {
    await post(route`/rest/api/3/workflows/update`, {
      statuses: found.statuses.map((s) => ({ id: s.id, name: s.name, statusCategory: s.statusCategory, statusReference: s.statusReference })),
      workflows: [{ id: wf.id, version: wf.version, name: wf.name, statuses: wf.statuses, transitions: wf.transitions }],
    });
  }
  return { workflow: wf.name, transition: target.name, already };
}
