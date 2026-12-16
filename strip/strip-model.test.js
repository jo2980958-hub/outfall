import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepare, stripAt, nextEpaFlag, leadBefore } from './strip-model.js';
import { monthIndex } from '../engine/calendar.js';

const chunk = JSON.parse(readFileSync(new URL('../permits/snapshot/chunks/c000.json', import.meta.url), 'utf8'));
const lancaster = chunk.permits.find((p) => p.npdes === 'OH0026026');

test('Lancaster: casebook permit is in chunk 0', () => assert.ok(lancaster));

test('Lancaster: EPA flagged FY2026 Q1 and the warning showed three months before it', () => {
  const m = prepare(lancaster);
  const q = m.quarters.find((x) => x.yq === '20261');
  assert.equal(q.epaFlag, true);
  assert.equal(leadBefore(m, '20261'), 3);
});

test('Lancaster: one month from the flag at the end of September 2025, driven by chlorine', () => {
  const m = prepare(lancaster);
  const s = stripAt(m, monthIndex('2025-09'));
  assert.equal(s.monthsToFlag, 1);
  assert.match(s.driver.limit.name, /chlorine/i);
  assert.equal(nextEpaFlag(m, monthIndex('2025-09')).yq, '20261');
});

test('strip rows carry six cells each', () => {
  const m = prepare(lancaster);
  for (const r of stripAt(m, monthIndex('2025-09')).rows) assert.equal(r.cells.length, 6);
});
