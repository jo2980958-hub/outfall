import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkCeilings } from './ceiling-check.js';

test('a limit one bad month away, then a month past the ceiling, completes the count', () => {
  const limit = { id: 'P|001|00610|1|MK', monthlyAvg: true, qualifier: '<=', limit: 10, group: '2' };
  const readings = [[0, 13], [1, 5], [2, 5], [3, 5], [4, 5], [5, 5], [6, 13]].map(([m, v]) => ({ limitId: limit.id, month: 100 + m, value: v, qualifier: '<=', limit: 10 }));
  const t = checkCeilings(new Map([['P', { limits: [limit], readings }]]), 100, 110);
  assert.ok(t.ceilings >= 1);
  assert.equal(t.contradictions, 0);
  assert.ok(t.pastAndMet >= 1);
});

test('measured on all seven states: no contradictions, held-out states included', () => {
  const r = JSON.parse(readFileSync(new URL('./results/ceiling.json', import.meta.url), 'utf8'));
  for (const st of ['OH', 'PA', 'MO', 'MI', 'CA', 'IL', 'CO']) assert.equal(r.states[st].contradictions, 0, st);
  assert.equal(r.heldOut.nextReported, 13510);
  assert.equal(r.heldOut.insideAndOpen + r.heldOut.pastAndMet, r.heldOut.nextReported);
});
