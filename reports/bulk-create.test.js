import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInChunks } from './bulk-create.js';

const upd = (n) => Array.from({ length: n }, (_, i) => ({ fields: { summary: `item ${i}` }, properties: [{ value: { kind: i ? 'over' : 'report' } }] }));

test('an element Jira refuses comes back as failed, the rest are recorded', async () => {
  const recorded = [];
  const r = await createInChunks(upd(3), async (chunk) => ({
    made: [chunk[0], chunk[2]].map((request, i) => ({ request, issue: { key: `A-${i}` } })),
    failed: [{ request: chunk[1], error: { elementErrors: { errors: { summary: 'too long' } } } }],
  }), async (m) => { recorded.push(...m); });
  assert.equal(recorded.length, 2);
  assert.deepEqual(r.failed.map((f) => [f.summary, f.kind]), [['item 1', 'over']]);
});

test('a chunk that throws fails all its elements, and earlier chunks stay recorded', async () => {
  const recorded = [];
  let calls = 0;
  const r = await createInChunks(upd(60), async (chunk) => {
    if (calls++) throw new Error('429 rate limited');
    return { made: chunk.map((request, i) => ({ request, issue: { key: `A-${i}` } })), failed: [] };
  }, async (m) => { recorded.push(...m); });
  assert.equal(recorded.length, 50);
  assert.equal(r.failed.length, 10);
  assert.match(r.failed[0].error, /rate limited/);
});
