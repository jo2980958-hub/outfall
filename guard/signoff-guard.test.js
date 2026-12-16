import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide } from './signoff-guard.js';

test('sign-off passes with nothing open', () => assert.deepEqual(decide([], []), { result: true }));
test('an open 24-hour report refuses and quotes the regulation', () => {
  const d = decide([{ key: 'PA26239-7' }], []);
  assert.equal(d.result, false);
  assert.match(d.errorMessage, /PA26239-7 is still open \(40 CFR 122\.41\(l\)\(6\)\)/);
});
test('missing causes are listed', () => {
  const d = decide([], [{ key: 'A-1' }, { key: 'A-2' }]);
  assert.match(d.errorMessage, /A-1, A-2 have no recorded cause/);
});
test('one missing cause reads in the singular', () => assert.match(decide([], [{ key: 'A-1' }]).errorMessage, /A-1 has no recorded cause/));
test('both reasons together', () => {
  const d = decide([{ key: 'A-9' }], [{ key: 'A-1' }]);
  assert.match(d.errorMessage, /still open .*; A-1 has no recorded cause\.$/);
});
