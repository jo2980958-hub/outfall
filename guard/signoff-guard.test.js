import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, blockerList } from './signoff-rules.js';

const filed = { phonedOn: '2026-09-04', writtenOn: '2026-09-08', reference: 'DEP call log 4471' };

test('sign-off passes with nothing to do', () => assert.deepEqual(decide([], []), { result: true }));
test('a complete, closed 24-hour report does not block', () => assert.deepEqual(decide([{ key: 'PA26239-5', done: true, ...filed }], []), { result: true }));
test('an empty 24-hour record names every missing field and that it is open', () => {
  const d = decide([{ key: 'PA26239-5', done: false }], []);
  assert.equal(d.result, false);
  assert.equal(d.errorMessage, 'Outfall: sign-off refused. 24-hour report on file PA26239-5 has no date phoned, no date the written report went and no reference and is still open (40 CFR 122.41(l)(6)).');
});
test('a closed record with no date phoned still refuses', () => {
  const d = decide([{ key: 'PA26239-5', done: true, ...filed, phonedOn: '' }], []);
  assert.match(d.errorMessage, /24-hour report on file PA26239-5 has no date phoned \(40 CFR/);
  assert.doesNotMatch(d.errorMessage, /still open/);
});
test('a complete record left open refuses', () => {
  assert.match(decide([{ key: 'PA26239-5', done: false, ...filed }], []).errorMessage, /PA26239-5 is still open/);
});
test('two missing fields read naturally', () => {
  assert.match(decide([{ key: 'A-3', done: true, phonedOn: '2026-09-04' }], []).errorMessage, /has no date the written report went and no reference \(/);
});
test('missing causes are listed', () => assert.match(decide([], [{ key: 'A-1' }, { key: 'A-2' }]).errorMessage, /A-1 and A-2 have no recorded cause\.$/));
test('three missing causes', () => assert.match(decide([], [{ key: 'A-1' }, { key: 'A-2' }, { key: 'A-4' }]).errorMessage, /A-1, A-2 and A-4 have no recorded cause/));
test('one missing cause reads in the singular', () => assert.match(decide([], [{ key: 'A-1' }]).errorMessage, /A-1 has no recorded cause/));
test('both reasons together, one sentence each', () => {
  const list = blockerList([{ key: 'A-9', done: false, ...filed }], [{ key: 'A-1' }]);
  assert.equal(list.length, 2);
  assert.match(decide([{ key: 'A-9', done: false, ...filed }], [{ key: 'A-1' }]).errorMessage, /still open .*; A-1 has no recorded cause\.$/);
});
test('the validator answer carries nothing but result and message', () => {
  assert.deepEqual(Object.keys(decide([{ key: 'A-9', done: false }], [])).sort(), ['errorMessage', 'result']);
});
