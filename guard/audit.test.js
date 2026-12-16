import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chainHash, verifyChain } from './audit.js';

test('chain hash covers the previous hash', () => {
  const a = chainHash('0'.repeat(64), 1, 'track', 'PA0026239', '{}');
  const b = chainHash(a, 2, 'import', 'PA0026239', '{"month":"2026-09"}');
  assert.notEqual(a, b);
  assert.equal(verifyChain([
    { seq: 1, prev_hash: '0'.repeat(64), at_ms: 1, kind: 'track', npdes: 'PA0026239', detail: '{}', hash: a },
    { seq: 2, prev_hash: a, at_ms: 2, kind: 'import', npdes: 'PA0026239', detail: '{"month":"2026-09"}', hash: b },
  ]), null);
});

test('a changed detail breaks the chain at that row', () => {
  const a = chainHash('0'.repeat(64), 1, 'signoff', 'OH0026026', '{"by":"x"}');
  assert.equal(verifyChain([{ seq: 7, prev_hash: '0'.repeat(64), at_ms: 1, kind: 'signoff', npdes: 'OH0026026', detail: '{"by":"y"}', hash: a }]), 7);
});
