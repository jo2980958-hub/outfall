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

// EPA's own values are never overwritten by an upload
const withValues = (values) => ({ ...permit, values });
test('a month EPA already holds is refused, naming the month', () => {
  const v = validateRows([ok({ month: '2025-03' })], withValues([[0, '2025-03', 0.8, '', '', '', '', 1, '<=', 'mg/L', 'snapshot']]));
  assert.equal(v.ok, false);
  assert.match(v.error, /EPA's records already hold Mar 2025 for OH0000001/);
});
test('bundle-shaped values without a source count as EPA\'s', () => {
  assert.equal(validateRows([ok({ month: '2025-03' })], withValues([[0, '2025-03', 0.8, '']])).ok, false);
});
test('a month EPA does not have yet is accepted', () => {
  assert.equal(validateRows([ok()], withValues([[0, '2025-03', 0.8, '', '', '', '', 1, '<=', 'mg/L', 'snapshot']])).ok, true);
});
test('a month only an earlier upload holds is not an EPA month', () => {
  assert.equal(validateRows([ok()], withValues([[0, '2026-09', 1.1, '', '', '', '', 1, '<=', 'mg/L', 'import']])).ok, true);
});

test('a month that has not happened yet is refused; an old gap is accepted', () => {
  const withData = { ...permit, values: [['OH0000001/001/00610/1/MK', '2026-08', 1, '', '', '', '', 2, '', 'mg/L', 'epa']] };
  assert.equal(validateRows([ok({ month: '2025-11' })], withData).ok, true);
  assert.match(validateRows([ok({ month: '2031-01' })], withData).error, /Jan 2031 hasn't happened yet/);
});
