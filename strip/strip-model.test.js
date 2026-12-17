import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepare, stripAt, nextEpaFlag, leadBefore, warnedSince } from './strip-model.js';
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

test('Spring Creek after September: the chart draws ammonia in mg/L, as its other months are', async () => {
  const { worstPerMonth } = await import('../reports/assess.js');
  const all = [0, 1, 2].flatMap((i) => JSON.parse(readFileSync(new URL(`../permits/snapshot/chunks/c00${i}.json`, import.meta.url), 'utf8')).permits);
  const spring = all.find((p) => p.npdes === 'PA0026239');
  const rep = JSON.parse(readFileSync(new URL('../permits/snapshot/reports.json', import.meta.url), 'utf8')).PA0026239;
  const sept = rep.rows.map((v) => ({ limitId: rep.limits[v[0]], month: v[1], value: v[2], nodi: v[3] || '', limit: v[7], qualifier: v[8], unit: v[9] }));
  const idx = new Map(spring.limits.map((l, i) => [l.id, i]));
  const asRow = (r) => [idx.get(r.limitId), r.month, r.value, r.nodi, '', '', '', r.limit, r.qualifier, r.unit, 'import'];
  // the count reads the worst value (the load, 3.6 times its limit) ...
  const stored = { ...spring, values: [...spring.values, ...worstPerMonth(sept, spring).map(asRow)] };
  const loadOnly = stripAt(prepare(stored), monthIndex('2026-09')).rows.find((r) => r.limit.id === 'PA0026239/001/00610/1/MK');
  assert.equal(loadOnly.cells.at(-1).unit, 'kg/d');
  // ... and with every reported value on hand the chart prints the concentration, still far over
  const m = prepare({ ...stored, reported: worstPerMonth(sept, spring, true).map(asRow) });
  const row = stripAt(m, monthIndex('2026-09')).rows.find((r) => r.limit.id === 'PA0026239/001/00610/1/MK');
  const units = row.cells.filter((c) => c.reported).map((c) => c.unit);
  assert.deepEqual([...new Set(units)], ['mg/L']);
  const last = row.cells.at(-1);
  assert.deepEqual([last.value, last.limitThen, last.far], [3.5, 1, true]);
  assert.equal(row.monthsToFlag, 0);
});

test('Spring Creek: Outfall warned from Sep 2025, ten months before the Jul–Sep 2026 quarter EPA flagged', () => {
  const all = [0, 1, 2].flatMap((i) => JSON.parse(readFileSync(new URL(`../permits/snapshot/chunks/c00${i}.json`, import.meta.url), 'utf8')).permits);
  const model = prepare(all.find((p) => p.npdes === 'PA0026239'));
  assert.equal(warnedSince(model, '20264'), monthIndex('2025-09'));
});
