import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { splitRecord, csvRecords, csvRows, readDmrs, readQncr, loadRefs } from './read-echo.js';
import { monthIndex } from '../engine/calendar.js';

const dir = mkdtempSync(join(tmpdir(), 'outfall-echo-'));
/** @param {string} name @param {string} body */
function gz(name, body) {
  const f = join(dir, name);
  writeFileSync(f, gzipSync(Buffer.from(body, 'utf8')));
  return f;
}

const SPLITS = [
  ['a,b,c', ['a', 'b', 'c']],
  ['"a","b","c"', ['a', 'b', 'c']],
  ['"a,1",,"c"', ['a,1', '', 'c']],
  ['"say ""hi""",x', ['say "hi"', 'x']],
  ['', ['']],
  [',', ['', '']],
  ['"ab"c,d', ['abc', 'd']],
  ['"unterminated', ['unterminated']],
  ['x,"y"', ['x', 'y']],
  ['"",""', ['', '']],
  ['" ",1', [' ', '1']],
];
for (const [rec, want] of SPLITS) {
  test(`splitRecord ${JSON.stringify(rec)}`, () => assert.deepEqual(splitRecord(/** @type {string} */ (rec)), want));
}

test('csvRecords: CRLF, blank lines, a quoted field across lines, no final newline', async () => {
  const f = gz('a.csv.gz', 'h1,h2\r\n"x\r\ny",2\r\n\r\n3,"4"');
  const recs = [];
  for await (const r of csvRecords(f)) recs.push(r);
  assert.deepEqual(recs, [['h1', 'h2'], ['x\ny', '2'], ['3', '4']]);
});

test('csvRecords: plain (not gzip) file and latin-1 bytes', async () => {
  const f = join(dir, 'b.csv');
  writeFileSync(f, Buffer.from([0x61, 0x2c, 0xe9, 0x0a]));
  const recs = [];
  for await (const r of csvRecords(f, { encoding: 'latin1' })) recs.push(r);
  assert.deepEqual(recs, [['a', 'é']]);
});

test('csvRows: short rows leave missing fields undefined', async () => {
  const f = gz('c.csv.gz', 'A,B,C\n1,2\n');
  const rows = [];
  for await (const r of csvRows(f)) rows.push(r);
  assert.deepEqual(rows, [{ A: '1', B: '2', C: undefined }]);
});

const HEAD = 'EXTERNAL_PERMIT_NMBR,PERM_FEATURE_NMBR,PARAMETER_CODE,PARAMETER_DESC,MONITORING_LOCATION_CODE,STATISTICAL_BASE_CODE,LIMIT_VALUE_QUALIFIER_CODE,LIMIT_TYPE_CODE,LIMIT_VALUE_STANDARD_UNITS,STANDARD_UNIT_DESC,DMR_VALUE_STANDARD_UNITS,NODI_CODE,MONITORING_PERIOD_END_DATE,VIOLATION_CODE';
/** @param {Partial<Record<string, string>>} o */
function row(o) {
  const d = {
    EXTERNAL_PERMIT_NMBR: 'XX0000001', PERM_FEATURE_NMBR: '001', PARAMETER_CODE: '00530', PARAMETER_DESC: 'Solids, total suspended',
    MONITORING_LOCATION_CODE: '1', STATISTICAL_BASE_CODE: 'MK', LIMIT_VALUE_QUALIFIER_CODE: '<=', LIMIT_TYPE_CODE: 'ENF',
    LIMIT_VALUE_STANDARD_UNITS: '30', STANDARD_UNIT_DESC: 'mg/L', DMR_VALUE_STANDARD_UNITS: '20', NODI_CODE: '',
    MONITORING_PERIOD_END_DATE: '01/31/2025', VIOLATION_CODE: '', ...o,
  };
  return HEAD.split(',').map((h) => `"${/** @type {any} */ (d)[h]}"`).join(',');
}

test('readDmrs applies the oracle filters and keeps each row\'s own limit', async () => {
  const f = gz('dmr.csv.gz', [HEAD,
    row({}),
    row({ DMR_VALUE_STANDARD_UNITS: '45', MONITORING_PERIOD_END_DATE: '02/28/2025', LIMIT_VALUE_STANDARD_UNITS: '40', VIOLATION_CODE: 'E90' }),
    row({ LIMIT_TYPE_CODE: 'ALR' }),
    row({ DMR_VALUE_STANDARD_UNITS: '' , VIOLATION_CODE: 'E90' }),
    row({ NODI_CODE: 'C' }),
    row({ LIMIT_VALUE_QUALIFIER_CODE: '' }),
    row({ MONITORING_PERIOD_END_DATE: '09/30/2022', DMR_VALUE_STANDARD_UNITS: '99' }),
    row({ STATISTICAL_BASE_CODE: 'DD', DMR_VALUE_STANDARD_UNITS: '31' }),
    row({ EXTERNAL_PERMIT_NMBR: 'XX0000002', PARAMETER_CODE: '99999' }),
  ].join('\n'));
  const refs = { monthlyAvg: new Map([['MK', 'A'], ['DD', 'N']]), group: new Map([['00530', '2']]) };
  const { rows, permits, e90 } = await readDmrs({ files: [f], refs, lo: monthIndex('2022-10'), hi: monthIndex('2026-09') });
  assert.equal(rows, 9);
  assert.deepEqual([...permits.keys()], ['XX0000001', 'XX0000002']);
  const p = permits.get('XX0000001');
  assert.deepEqual(p.limits.map((l) => [l.id, l.monthlyAvg, l.group, l.limit]), [
    ['XX0000001|001|00530|1|MK', true, '2', 30],
    ['XX0000001|001|00530|1|DD', false, '2', 30],
  ]);
  assert.deepEqual(p.readings.map((r) => [r.month, r.value, r.limit]), [
    [monthIndex('2025-01'), 20, 30], [monthIndex('2025-02'), 45, 40], [monthIndex('2025-01'), 31, 30],
  ]);
  assert.equal(permits.get('XX0000002').limits[0].group, '');
  // the trimmed Sept 2022 row (over) still counts for the single-value check, as snc.py did
  assert.deepEqual(e90, { tp: 1, fp: 2, fn: 0, tn: 2, e90WithoutValue: 1, unknownQualifier: 1 });
});

test('readQncr keeps the last code per permit-quarter', async () => {
  const f = gz('q.csv.gz', 'NPDES_ID,YEARQTR,HLRNC\nXX1,20251,N\nXX1,20252, \nXX1,20251,E\n');
  const q = await readQncr(f);
  assert.equal(q.get('XX1|20251'), 'E');
  assert.equal(q.get('XX1|20252'), ' ');
});

test('loadRefs reads the committed EPA reference tables', async () => {
  const refs = await loadRefs(new URL('./ref', import.meta.url).pathname);
  assert.equal(refs.monthlyAvg.get('MK'), 'A');
  assert.ok(['1', '2'].includes(refs.group.get('00530') ?? ''));
  assert.ok(refs.group.size > 2000);
});
