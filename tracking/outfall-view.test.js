import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { monthRanges, seasonalLimit, epaLine, outfallView } from './outfall-view.js';
import { vsLimit, worstFirst } from './value-words.js';

const dir = new URL('../permits/snapshot/chunks/', import.meta.url);
const permits = new Map(readdirSync(dir).flatMap((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')).permits).map((p) => [p.npdes, p]));

test('month ranges wrap the year', () => {
  assert.equal(monthRanges([5, 6, 7, 8, 9]), 'Jun–Oct');
  assert.equal(monthRanges([10, 11, 0, 1, 2, 3]), 'Nov–Apr');
  assert.equal(monthRanges([0, 4]), 'Jan, May');
  assert.equal(monthRanges([...Array(12).keys()]), 'all year');
});
test('a limit that never changes reads plainly', () => {
  const p = { limits: [{ id: 'L' }], values: [[0, '2026-01', 1, '', '', '', '', 30, '<='], [0, '2026-07', 1, '', '', '', '', 30, '<=']] };
  assert.equal(seasonalLimit(p, 'L', 30, 'mg/L', '<='), '30 mg/L');
});
test('a seasonal limit names its months and the loosest other value', () => {
  const v = (m, l) => [0, m, 1, '', '', '', '', l, '<='];
  const p = { limits: [{ id: 'L' }], values: [v('2025-11', 5.5), v('2026-03', 4), v('2026-06', 1), v('2026-07', 1), v('2026-08', 1)] };
  assert.equal(seasonalLimit(p, 'L', 1, 'mg/L', '<='), '1 mg/L (Jun–Aug), up to 5.5 mg/L in other months');
});
test('Spring Creek ammonia names its seasons', () => {
  const view = outfallView(permits.get('PA0026239'), '001');
  assert.match(view.limitText, /^Ammonia, monthly average at most 1 mg\/L \(.+\), up to [\d.]+ mg\/L in other months$/);
  assert.match(view.sentence, /^For Sep 2026 not to complete EPA’s count, keep the ammonia monthly average at outfall 001 (under|at or below) [\d.]+ mg\/L\./);
  assert.match(view.target, /^keep ammonia (under|at or below) [\d.]+ mg\/L( \(the limit is [\d.]+ mg\/L\))?$/);
});
test('EPA’s flag beside a look-ahead status gets the reconciling sentence', () => {
  assert.match(epaLine({ epaLastFlag: 'E', epaQuarter: '20264' }, 1).note, /keeps a flag on from an earlier quarter/);
  assert.equal(epaLine({ epaLastFlag: 'E', epaQuarter: '20264' }, 0).note, '');
  assert.equal(epaLine({ epaLastFlag: 'C' }, 1).note, '');
  assert.equal(epaLine({}, 1), null);
});
test('values read against the numbers shown', () => {
  assert.equal(vsLimit({ value: 40800, limit: 1000, qualifier: '<=' }).text, '41 times the limit');
  assert.equal(vsLimit({ value: 137, limit: 34, qualifier: '<=' }).text, '4 times the limit');
  assert.equal(vsLimit({ value: 3.5, limit: 1, qualifier: '<=' }).text, '3.5 times the limit');
  assert.equal(vsLimit({ value: 1.3, limit: 1, qualifier: '<=' }).text, '30% over');
  assert.equal(vsLimit({ value: 4.2, limit: 5, qualifier: '>=' }).text, '16% under the minimum');
});
test('worst first', () => {
  const vs = worstFirst([{ value: 1.3, limit: 1, qualifier: '<=' }, { value: 40800, limit: 1000, qualifier: '<=' }, { value: 3.5, limit: 1, qualifier: '<=' }]);
  assert.deepEqual(vs.map((v) => v.value), [40800, 3.5, 1.3]);
});
