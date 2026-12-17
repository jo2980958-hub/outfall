// Who may do what. Outfall's resolvers run as the app, so it checks the signed-in person's own
// Jira permissions before acting on their behalf.
import { route } from '@forge/api';
import { post } from './jira-rest.js';

export class NotAllowed extends Error {}

/**
 * @param {string} accountId
 * @param {{ global?: string[], project?: { id: string, permissions: string[] } }} need
 */
export async function hasPermissions(accountId, need) {
  if (!accountId) return false;
  const body = { accountId, globalPermissions: need.global || [] };
  if (need.project) body.projectPermissions = [{ permissions: need.project.permissions, projects: [Number(need.project.id)] }];
  const r = await post(route`/rest/api/3/permissions/check`, body);
  const globalOk = (need.global || []).every((p) => (r.globalPermissions || []).includes(p));
  const projectOk = !need.project || need.project.permissions.every((p) => (r.projectPermissions || []).some((x) => x.permission === p && (x.projects || []).map(Number).includes(Number(need.project.id))));
  return globalOk && projectOk;
}

/**
 * Creating a project and changing a workflow, reloading data or choosing the packet space is a Jira
 * administrator's job. @param {string} accountId @param {string} [what] the action, for the message
 */
export async function requireJiraAdmin(accountId, what = 'start tracking a permit: it creates a project and changes its workflow') {
  if (!(await hasPermissions(accountId, { global: ['ADMINISTER'] }))) {
    throw new NotAllowed(`Only a Jira administrator can ${what}.`);
  }
}

/** @param {string} accountId @param {string} projectId @param {string[]} permissions @param {string} what */
export async function requireProject(accountId, projectId, permissions, what) {
  if (!(await hasPermissions(accountId, { project: { id: projectId, permissions } }))) {
    throw new NotAllowed(`You need ${permissions.join(' and ').toLowerCase().replace(/_/g, ' ')} permission in this permit's project to ${what}.`);
  }
}
