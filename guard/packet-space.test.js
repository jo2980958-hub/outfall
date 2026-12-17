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

import { nextCursor } from './packet-space.js';

test('spaces past the first page are listed: the next cursor is read from the link', () => {
  assert.equal(nextCursor({ _links: { next: '/wiki/api/v2/spaces?limit=250&type=global&status=current&cursor=eyJpZCI6MTAwfQ%3D%3D' } }), 'eyJpZCI6MTAwfQ==');
  assert.equal(nextCursor({ _links: { next: '/wiki/api/v2/spaces?cursor=abc&limit=250' } }), 'abc');
});
test('the last page has no next cursor', () => {
  assert.equal(nextCursor({ results: [], _links: {} }), null);
  assert.equal(nextCursor({}), null);
  assert.equal(nextCursor(null), null);
});
