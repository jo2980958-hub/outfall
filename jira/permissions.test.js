import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requireJiraAdmin, NotAllowed } from './permissions.js';

// no account id: hasPermissions answers false without calling Jira
test('the refusal names the action that was refused', async () => {
  await assert.rejects(requireJiraAdmin('', "reload Outfall's permit data"), (e) => e instanceof NotAllowed && e.message === "Only a Jira administrator can reload Outfall's permit data.");
  await assert.rejects(requireJiraAdmin('', 'choose where certification packets go'), { message: 'Only a Jira administrator can choose where certification packets go.' });
});
test('tracking a permit keeps its own message', async () => {
  await assert.rejects(requireJiraAdmin(''), { message: 'Only a Jira administrator can start tracking a permit: it creates a project and changes its workflow.' });
});
