import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requireGuard } from './attach-guard.js';

const tracked = { project_id: '10001', project_key: 'PA26239', outfall_issue: '10002' };

test('a guard that attaches lets the month through', async () => {
  const r = await requireGuard(tracked, async (p, t) => ({ workflow: `wf ${p} ${t}`, transition: 'Done', already: true }));
  assert.equal(r.workflow, 'wf 10001 10002');
});

test('a guard that cannot attach stops the month and says why', async () => {
  await assert.rejects(requireGuard(tracked, async () => { throw new Error('409 workflow version changed'); }),
    /couldn't put its sign-off check on the PA26239 workflow \(409 workflow version changed\), so it hasn't added the month/);
});
