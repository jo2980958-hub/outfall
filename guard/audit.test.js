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

test('a row removed from the middle of a permit\'s chain is caught', async () => {
  const { chainHash: h } = await import('./audit.js');
  const z = '0'.repeat(64);
  const r1 = { seq: 1, at_ms: 1, kind: 'a', npdes: 'P', detail: '1', prev_hash: z, chain: 'permit' }; r1.hash = h(r1.prev_hash, 1, 'a', 'P', '1');
  const r2 = { seq: 5, at_ms: 2, kind: 'b', npdes: 'P', detail: '2', prev_hash: r1.hash, chain: 'permit' }; r2.hash = h(r2.prev_hash, 2, 'b', 'P', '2');
  const r3 = { seq: 9, at_ms: 3, kind: 'c', npdes: 'P', detail: '3', prev_hash: r2.hash, chain: 'permit' }; r3.hash = h(r3.prev_hash, 3, 'c', 'P', '3');
  assert.equal(verifyChain([r1, r2, r3]), null);
  assert.equal(verifyChain([r1, r3]), 9);
  assert.equal(verifyChain([r2, r3]), 5);
});
