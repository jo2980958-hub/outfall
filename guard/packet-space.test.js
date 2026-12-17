import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseSpace } from './packet-space.js';

const spaces = [
  { id: '1', key: 'EO', name: 'Employee Onboarding' },
  { id: '2', key: 'ENV', name: 'Environmental compliance' },
  { id: '3', key: 'OUT', name: 'Outfall certification packets' },
];

test('the space an admin chose wins', () => {
  assert.equal(chooseSpace(spaces, 'EO').key, 'EO');
});
test('without a choice, a space named for the work is used before the first one', () => {
  assert.equal(chooseSpace(spaces, null).key, 'ENV');
  assert.equal(chooseSpace([spaces[0], spaces[2]], null).key, 'OUT');
});
test('a saved choice that no longer exists falls back', () => {
  assert.equal(chooseSpace(spaces, 'GONE').key, 'ENV');
});
test('only unrelated spaces: the first one; none: null', () => {
  assert.equal(chooseSpace([spaces[0]], null).key, 'EO');
  assert.equal(chooseSpace([], 'EO'), null);
});
