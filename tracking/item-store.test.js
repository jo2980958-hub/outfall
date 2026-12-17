import { test } from 'node:test';
import assert from 'node:assert/strict';
// the record lock
import { isLocked } from './item-store.js';
test('a signed-off report is locked from the table, whatever the issue property says', () => {
  assert.equal(isLocked({ signed_ms: 1797480000000 }, null), true);
  assert.equal(isLocked({ signed_ms: 0 }, { signedBy: 'x' }), false);
});
test('a row from before the lock column falls back to the packet', () => {
  assert.equal(isLocked({ signed_ms: null }, { signedBy: 'x' }), true);
  assert.equal(isLocked({}, null), false);
});
