import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRows, MAX_ROWS } from './validate-rows.js';

const permit = { npdes: 'OH0000001', limits: [{ id: 'OH0000001/001/00610/1/MK' }, { id: 'OH0000001/001/00530/1/MK' }] };
const ok = (r) => ({ limitId: 'OH0000001/001/00610/1/MK', month: '2026-09', value: 1.2, ...r });

test('good rows pass and are normalised', () => {
  const v = validateRows([ok({ value: '1.5', nodi: 'b' })], permit);
  assert.equal(v.ok, true);
  assert.deepEqual(v.rows[0], { limitId: 'OH0000001/001/00610/1/MK', month: '2026-09', value: 1.5, nodi: 'B' });
});
test('empty, not an array, too many', () => {
  assert.match(validateRows([], permit).error, /no values/);
  assert.match(validateRows('x', permit).error, /no values/);
  assert.match(validateRows(Array.from({ length: MAX_ROWS + 1 }, () => ok()), permit).error, /at most/);
});
test('a limit the permit lacks is refused', () => assert.match(validateRows([ok({ limitId: 'XX/1' })], permit).error, /does not have/));
test('bad month, bad number, bad code, bad qualifier, bad limit', () => {
  assert.match(validateRows([ok({ month: '2026-13' })], permit).error, /YYYY-MM/);
  assert.match(validateRows([ok({ value: 'abc' })], permit).error, /not a number/);
  assert.match(validateRows([ok({ nodi: 'DROP TABLE' })], permit).error, /no-data code/);
  assert.match(validateRows([ok({ qualifier: '!=' })], permit).error, /qualifier/);
  assert.match(validateRows([ok({ limit: 'x' })], permit).error, /limit that is not a number/);
});
test('two months refused', () => {
  assert.match(validateRows([ok(), ok({ limitId: 'OH0000001/001/00530/1/MK', month: '2026-10' })], permit).error, /One month per report/);
});
test('blank values without a code are dropped; all blank is refused', () => {
  assert.equal(validateRows([ok(), ok({ value: '' })], permit).rows.length, 1);
  assert.match(validateRows([ok({ value: null })], permit).error, /no values/);
});
test('a non-object row is refused', () => assert.match(validateRows([null], permit).error, /not a value/));
