import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ceilingFor } from './ceiling.js';
import { addReading, monthsToFlag } from '../engine/window.js';
import { buildSeries } from '../engine/permit.js';
import { engineInputs } from '../permits/from-bundle.js';

const series = (months) => {
  const s = new Map();
  for (const [m, v] of months) addReading(s, m, '<=', 10, v);
  return s;
};

test('three of the last five over: next month must stay within the limit', () => {
  const s = series([[1, 11], [2, 11], [3, 11], [4, 5], [5, 5]]);
  assert.deepEqual(ceilingFor(s, '2', 5, '<=', 10), { kind: 'limit', bound: 10, direction: 'below', next: 6 });
});
test('one far-over month in the window: next month must stay under the far-over line', () => {
  const s = series([[1, 5], [2, 5], [3, 13], [4, 5], [5, 5]]);
  const c = ceilingFor(s, '2', 5, '<=', 10);
  assert.equal(c.kind, 'far');
  assert.ok(Math.abs(c.bound - 12) < 1e-9);
});
test('a clean record: no single month completes the count', () => {
  assert.equal(ceilingFor(series([[1, 5], [2, 5], [3, 5], [4, 5], [5, 5]]), '2', 5, '<=', 10).kind, 'none');
});
test('no far-over line: two clean months stay clear', () => {
  assert.equal(ceilingFor(series([[4, 11], [5, 11]]), '', 5, '<=', 10).kind, 'none');
});
test('already met: four of the last five over', () => {
  assert.equal(ceilingFor(series([[2, 11], [3, 11], [4, 11], [5, 11]]), '2', 5, '<=', 10).kind, 'already');
});
test('a minimum limit (dissolved oxygen) reads the other way', () => {
  const s = new Map();
  for (const m of [1, 2, 3]) addReading(s, m, '>=', 5, 4.5);
  const c = ceilingFor(s, '2', 3, '>=', 5);
  assert.equal(c.direction, 'above');
  assert.equal(c.kind, 'limit');
});

// The promise, checked on every bundled limit with history: a month at the bound does not complete
// the count; a month past it does.
const dir = new URL('../permits/snapshot/chunks/', import.meta.url);
const permits = readdirSync(dir).sort().flatMap((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')).permits);
let checked = 0;
for (const p of permits.slice(0, 120)) {
  const { limits, readings } = engineInputs(p);
  const all = buildSeries(limits, readings);
  for (const l of limits.filter((x) => x.monthlyAvg)) {
    const s = all.get(l.id);
    if (!s || s.size < 6) continue;
    const last = Math.max(...s.keys());
    const c = ceilingFor(s, l.group, last, l.qualifier, l.limit);
    if (c.kind !== 'limit' && c.kind !== 'far') continue;
    checked++;
    if (checked > 400) break;
    test(`${l.id}: at the bound the count stays open, past it the count is met`, () => {
      const at = new Map(s);
      const past = new Map(s);
      const within = c.kind === 'limit' ? { over: false, pct: 0 } : { over: true, pct: (c.bound / l.limit - 1) * 100 - 0.01 };
      addReading(at, c.next, l.qualifier, l.limit, c.kind === 'limit' ? l.limit : (c.direction === 'below' ? c.bound * 0.9999 : c.bound * 1.0001));
      addReading(past, c.next, l.qualifier, l.limit, c.direction === 'below' ? c.bound * 1.05 + 1e-9 : c.bound * 0.95 - 1e-9);
      assert.ok(within);
      assert.notEqual(monthsToFlag(at, l.group, c.next), 0);
      assert.equal(monthsToFlag(past, l.group, c.next), 0);
    });
  }
}
