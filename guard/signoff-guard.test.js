import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, blockerList } from './signoff-rules.js';

const filed = { phonedOn: '2026-09-04', writtenOn: '2026-09-08', reference: 'DEP call log 4471' };

test('sign-off passes with nothing to do', () => assert.deepEqual(decide([], []), { result: true }));
test('a complete, closed 24-hour report does not block', () => assert.deepEqual(decide([{ key: 'PA26239-5', done: true, ...filed }], []), { result: true }));
test('an empty 24-hour record names every missing field and that it is open', () => {
  const d = decide([{ key: 'PA26239-5', done: false }], []);
  assert.equal(d.result, false);
  assert.equal(d.errorMessage, 'Outfall: sign-off refused. 24-hour report PA26239-5 is missing the phone date, written date and reference, and is still open. 24-hour reports: 40 CFR 122.41(l)(6). Fill these in on the Outfall panel of this work item.');
});
test('a closed record with no phone date still refuses', () => {
  assert.deepEqual(blockerList([{ key: 'PA26239-5', done: true, ...filed, phonedOn: '' }], []), ['24-hour report PA26239-5 is missing the phone date']);
});
test('a complete record left open refuses', () => {
  assert.deepEqual(blockerList([{ key: 'PA26239-5', done: false, ...filed }], []), ['24-hour report PA26239-5 is complete but still open']);
});
test('two missing fields read naturally', () => {
  assert.deepEqual(blockerList([{ key: 'A-3', done: true, phonedOn: '2026-09-04' }], []), ['24-hour report A-3 is missing the written date and reference']);
});
test('missing causes are listed', () => assert.deepEqual(blockerList([], [{ key: 'A-1' }, { key: 'A-2' }]), ['A-1 and A-2 need a cause and note']));
test('three missing causes', () => assert.deepEqual(blockerList([], [{ key: 'A-1' }, { key: 'A-2' }, { key: 'A-4' }]), ['A-1, A-2 and A-4 need a cause and note']));
test('one missing cause reads in the singular', () => assert.deepEqual(blockerList([], [{ key: 'A-1' }]), ['A-1 needs a cause and note']));
test('causes alone carry no 24-hour citation', () => assert.doesNotMatch(decide([], [{ key: 'A-1' }]).errorMessage, /122\.41/));
test('both reasons together, one sentence each', () => {
  const list = blockerList([{ key: 'A-9', done: false, ...filed }], [{ key: 'A-1' }]);
  assert.equal(list.length, 2);
  assert.match(decide([{ key: 'A-9', done: false, ...filed }], [{ key: 'A-1' }]).errorMessage, /still open\. A-1 needs a cause and note\. 24-hour reports/);
});
test('the validator answer carries nothing but result and message', () => {
  assert.deepEqual(Object.keys(decide([{ key: 'A-9', done: false }], [])).sort(), ['errorMessage', 'result']);
});
