import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemValues } from './issue-item.js';

const rows = [
  { outfall: '001', parameter: '01042', stat: 'daily mx', over: true, value: 0.2 },
  { outfall: '001', parameter: '01042', stat: 'monthly average', over: true, value: 0.09 },
  { outfall: '001', parameter: '74055', stat: 'inst max', over: true, value: 40800 },
  { outfall: '001', parameter: '00610', stat: 'monthly average', over: true, value: 3.5 },
  { outfall: '001', parameter: '00610', stat: 'wkly avg', over: false, value: 1 },
];

test('a 24-hour item shows a broken daily maximum ("DAILY MX"), not only "INST MAX"', () => {
  assert.deepEqual(itemValues({ kind: '24h', outfall: '001', parameter: '01042' }, rows).map((r) => r.stat), ['daily mx']);
  assert.deepEqual(itemValues({ kind: '24h', outfall: '001', parameter: '74055' }, rows).map((r) => r.stat), ['inst max']);
});
test('a 24-hour item for an upset shows the values over the limit', () => {
  assert.deepEqual(itemValues({ kind: '24h', outfall: '001', parameter: '00610' }, rows).map((r) => r.value), [3.5]);
});
test('an over-the-limit item shows every value over the limit', () => {
  assert.equal(itemValues({ kind: 'over', outfall: '001', parameter: '01042' }, rows).length, 2);
});
