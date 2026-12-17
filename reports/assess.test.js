import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assessReport, worstPerMonth, isMaximum } from './assess.js';

const chunks = [0, 1, 2].map((i) => JSON.parse(readFileSync(new URL(`../permits/snapshot/chunks/c00${i}.json`, import.meta.url), 'utf8')));
const permit = chunks.flatMap((c) => c.permits).find((p) => p.npdes === 'PA0026239');
const reports = JSON.parse(readFileSync(new URL('../permits/snapshot/reports.json', import.meta.url), 'utf8'));
const rows = reports.PA0026239.rows.map((v) => ({ limitId: reports.PA0026239.limits[v[0]], month: v[1], value: v[2], nodi: v[3] || '', limit: v[7], qualifier: v[8] }));

test('Spring Creek, September 2026: the report takes the permit from one month to zero', () => {
  const a = assessReport(permit, rows, ['74055']);
  assert.equal(a.month, '2026-09');
  assert.equal(a.before, 1);
  assert.equal(a.after, 0);
});

test('breaches group into one investigation per pollutant and outfall', () => {
  const a = assessReport(permit, rows, ['74055']);
  const names = a.groups.map((g) => g.parameter).sort();
  assert.equal(new Set(names).size, names.length);
  assert.ok(a.groups.length < a.over.length);
  assert.ok(a.groups.find((g) => g.parameter === '00610').flagNext, 'ammonia completes the count');
});

test('a maximum breach on a listed pollutant asks for a 24-hour report; unlisted does not', () => {
  assert.ok(assessReport(permit, rows, ['74055']).groups.find((g) => g.parameter === '74055').needs24h);
  assert.equal(assessReport(permit, rows, []).groups.find((g) => g.parameter === '74055').needs24h, null);
});

test('worstPerMonth keeps the worse of two values for one limit-month', () => {
  const l = permit.limits.find((x) => x.monthlyAvg);
  const kept = worstPerMonth([
    { limitId: l.id, month: '2026-09', value: l.limit * 0.5 },
    { limitId: l.id, month: '2026-09', value: l.limit * 3 },
  ], permit);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].value, l.limit * 3);
});

test('isMaximum reads the statistic', () => {
  assert.equal(isMaximum({ monthlyAvg: false, statDesc: 'DAILY MX', statBase: 'DD' }), true);
  assert.equal(isMaximum({ monthlyAvg: false, statDesc: 'INST MAX', statBase: 'IB' }), true);
  assert.equal(isMaximum({ monthlyAvg: false, statDesc: 'WKLY AVG', statBase: 'DB' }), false);
  assert.equal(isMaximum({ monthlyAvg: false, statDesc: 'WKLY MAX', statBase: 'DB' }), false);
  assert.equal(isMaximum({ monthlyAvg: true, statDesc: 'MO AVG', statBase: 'MK' }), false);
});

test('worstPerMonth by unit keeps a concentration and its load', () => {
  const l = permit.limits.find((x) => x.id === 'PA0026239/001/00610/1/MK');
  const two = [{ limitId: l.id, month: '2026-09', value: 3.5, limit: 1, unit: 'mg/L' }, { limitId: l.id, month: '2026-09', value: 82.2, limit: 22.7, unit: 'kg/d' }];
  assert.equal(worstPerMonth(two, permit).length, 1);
  assert.equal(worstPerMonth(two, permit, true).length, 2);
});
