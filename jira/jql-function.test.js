import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outfallsNearFlag } from './jql-function.js';

test('in returns the indexed comparison', () => {
  assert.equal(outfallsNearFlag({ clause: { operator: 'in', arguments: ['1'] } }).jql, 'issue.property[outfall.status].monthsToFlag <= 1');
});
test('not in returns the complement, including items without the property', () => {
  assert.equal(outfallsNearFlag({ clause: { operator: 'not in', arguments: ['2'] } }).jql,
    'issue.property[outfall.status].monthsToFlag > 2 OR issue.property[outfall.status].monthsToFlag IS EMPTY');
});
test('bad or missing arguments fall back to 1, negatives to 0', () => {
  assert.match(outfallsNearFlag({ clause: { operator: 'in', arguments: ['x'] } }).jql, /<= 1$/);
  assert.match(outfallsNearFlag({}).jql, /<= 1$/);
  assert.match(outfallsNearFlag({ clause: { operator: 'in', arguments: ['-3'] } }).jql, /<= 0$/);
});
