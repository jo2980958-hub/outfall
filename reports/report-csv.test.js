import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { splitCsv, blankSheet, parseReport, monthOf } from './report-csv.js';

const chunk = JSON.parse(readFileSync(new URL('../permits/snapshot/chunks/c000.json', import.meta.url), 'utf8'));
const permit = chunk.permits.find((p) => p.npdes === 'OH0026026');

test('splitCsv honours quotes and doubled quotes', () => {
  assert.deepEqual(splitCsv('a,"b, c","say ""hi""",'), ['a', 'b, c', 'say "hi"', '']);
});
test('monthOf reads ECHO and ISO dates', () => {
  assert.equal(monthOf('09/30/2026'), '2026-09');
  assert.equal(monthOf('2026-09'), '2026-09');
  assert.equal(monthOf('2026-09-30'), '2026-09');
  assert.equal(monthOf('Sept'), '');
});
test('blank sheet round-trips: filled values come back as report rows', () => {
  const sheet = blankSheet(permit, '2026-09').split('\n');
  const filled = [sheet[0], sheet[1].replace(/,2026-09,,$/, ',2026-09,12.5,'), sheet[2]].join('\n');
  const r = parseReport(filled, permit);
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].value, 12.5);
  assert.equal(r.rows[0].limitId, permit.limits[0].id);
  assert.equal(r.month, '2026-09');
});
test('ECHO column names are accepted, with the limit in force', () => {
  const l = permit.limits[0];
  const csv = `EXTERNAL_PERMIT_NMBR,PERM_FEATURE_NMBR,PARAMETER_CODE,MONITORING_LOCATION_CODE,STATISTICAL_BASE_CODE,MONITORING_PERIOD_END_DATE,DMR_VALUE_STANDARD_UNITS,NODI_CODE,LIMIT_VALUE_STANDARD_UNITS,LIMIT_VALUE_QUALIFIER_CODE
${permit.npdes},${l.outfall},${l.parameter},${l.location},${l.statBase},09/30/2026,7,,9,<=
OH9999999,${l.outfall},${l.parameter},${l.location},${l.statBase},09/30/2026,7,,9,<=`;
  const r = parseReport(csv, permit);
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].limit, 9);
  assert.match(r.skipped[0].reason, /another permit/);
});
test('unknown limits, bad values and missing columns are reported, not guessed', () => {
  const r = parseReport('outfall,parameter,statistic,month,value\n999,00000,MK,2026-09,1\n', permit);
  assert.equal(r.rows.length, 0);
  assert.match(r.skipped[0].reason, /no such limit/);
  assert.match(parseReport('outfall,month\n1,2026-09', permit).skipped[0].reason, /missing column/);
  const l = permit.limits[0];
  assert.match(parseReport(`outfall,parameter,location,statistic,month,value\n${l.outfall},${l.parameter},${l.location},${l.statBase},2026-09,abc`, permit).skipped[0].reason, /not a number/);
});
test('two months in one report are refused', () => {
  const [a, b] = permit.limits;
  const r = parseReport(`outfall,parameter,location,statistic,month,value\n${a.outfall},${a.parameter},${a.location},${a.statBase},2026-09,1\n${b.outfall},${b.parameter},${b.location},${b.statBase},2026-10,1`, permit);
  assert.match(r.skipped[0].reason, /one month per report/);
});
test('no-data codes come through without a value', () => {
  const l = permit.limits[0];
  const r = parseReport(`outfall,parameter,location,statistic,month,value,nodi\n${l.outfall},${l.parameter},${l.location},${l.statBase},2026-09,,C`, permit);
  assert.deepEqual(r.rows[0], { limitId: l.id, month: '2026-09', value: null, nodi: 'C' });
});
