import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { splitCsv, blankSheet, parseReport, monthOf } from './report-csv.js';
import { validateRows } from './validate-rows.js';
import { assessReport, worstPerMonth } from './assess.js';
import { statusOf } from '../permits/status.js';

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

// Spring Creek (PA0026239): ammonia's monthly average carries a concentration and a load, and its
// concentration limit changes with the season (1 mg/L in September).
const all = [0, 1, 2].map((i) => JSON.parse(readFileSync(new URL(`../permits/snapshot/chunks/c00${i}.json`, import.meta.url), 'utf8'))).flatMap((c) => c.permits);
const spring = all.find((p) => p.npdes === 'PA0026239');
const nextReports = JSON.parse(readFileSync(new URL('../permits/snapshot/reports.json', import.meta.url), 'utf8'));
// the bundled September report, as reports/add-report.js bundledReport() reads it
const bundled = nextReports.PA0026239.rows.map((v) => ({ limitId: nextReports.PA0026239.limits[v[0]], month: v[1], value: v[2], nodi: v[3] || '', limit: v[7], qualifier: v[8], unit: v[9] }));
const AMMONIA = 'PA0026239/001/00610/1/MK';

/** Fill the blank sheet with the bundled values whose limit and unit match a sheet line. */
function fillSheet(permit, rows) {
  const lines = blankSheet(permit, '2026-09').trim().split('\n');
  const out = [lines[0]];
  for (const line of lines.slice(1)) {
    const f = splitCsv(line);
    const id = `${permit.npdes}/${f[0]}/${f[1]}/${f[2]}/${f[3]}`;
    const r = rows.find((x) => x.limitId === id && x.unit === f[6]);
    out.push(r ? line.replace(/,,$/, `,${r.value ?? ''},${r.nodi}`) : line);
  }
  return out.join('\n');
}

test('the blank sheet has a line per limit and unit, with the limit in force that month', () => {
  const lines = blankSheet(spring, '2026-09').trim().split('\n').slice(1).map(splitCsv);
  const ammonia = lines.filter((f) => f[1] === '00610' && f[3] === 'MK');
  assert.deepEqual(ammonia.map((f) => [f[5], f[6]]), [['<= 22.7', 'kg/d'], ['<= 1', 'mg/L']]);
  // seasonal: December's concentration limit is 4 mg/L, not September's 1
  const dec = blankSheet(spring, '2026-12').trim().split('\n').slice(1).map(splitCsv).find((f) => f[1] === '00610' && f[3] === 'MK' && f[6] === 'mg/L');
  assert.equal(dec[5], '<= 4');
});

test('a lab typing the real September ammonia concentration gets it read against 1 mg/L', () => {
  const lines = blankSheet(spring, '2026-09').trim().split('\n');
  const i = lines.findIndex((l) => l.includes(',00610,1,MK,') && l.includes(',mg/L,'));
  const r = parseReport([lines[0], lines[i].replace(/,,$/, ',3.5,')].join('\n'), spring);
  assert.deepEqual(r.rows, [{ limitId: AMMONIA, month: '2026-09', value: 3.5, nodi: '', limit: 1, qualifier: '<=', unit: 'mg/L' }]);
  const v = validateRows(r.rows, spring);
  assert.ok(v.ok);
  const a = assessReport(spring, v.rows, []);
  assert.equal(a.over.length, 1);
  assert.equal(a.before, 1);
  assert.equal(a.after, 0);
});

test('a hand-made CSV with a unit but no limit column takes the limit in force for that unit', () => {
  const r = parseReport('outfall,parameter,location,statistic,month,value,unit\n001,00610,1,MK,2026-09,3.5,mg/L', spring);
  assert.equal(r.rows[0].limit, 1);
});

test('the real September values through the CSV move Spring Creek exactly as the bundled report does', () => {
  const viaCsv = parseReport(fillSheet(spring, bundled), spring);
  assert.equal(viaCsv.skipped.length, 0);
  const v = validateRows(viaCsv.rows, spring);
  assert.ok(v.ok);
  const a = assessReport(spring, v.rows, ['74055']);
  const b = assessReport(spring, bundled, ['74055']);
  assert.deepEqual([a.before, a.after], [1, 0]);
  assert.deepEqual([a.before, a.after], [b.before, b.after]);
  assert.deepEqual(a.groups.map((g) => [g.parameter, g.flagNext, Boolean(g.needs24h)]).sort(), b.groups.map((g) => [g.parameter, g.flagNext, Boolean(g.needs24h)]).sort());
  // every value the sheet carried is read against the same limit the bundled report holds
  for (const r of v.rows) {
    const same = bundled.find((x) => x.limitId === r.limitId && x.unit === r.unit);
    assert.ok(Math.abs(same.limit - r.limit) <= 1e-6 * Math.max(1, same.limit), `${r.limitId} ${r.unit}: ${r.limit} vs ${same.limit}`);
  }
  // and the stored month gives the same status as the bundled one
  const store = (rows) => {
    const idx = new Map(spring.limits.map((l, i) => [l.id, i]));
    const kept = worstPerMonth(rows, spring).map((r) => [idx.get(r.limitId), r.month, r.value, r.nodi || '', '', '', '', r.limit ?? null, r.qualifier || '', r.unit || '', 'import']);
    return statusOf({ ...spring, values: [...spring.values, ...kept] }, '2026-09').monthsToFlag;
  };
  assert.equal(store(v.rows), store(bundled));
  assert.equal(store(v.rows), 0);
});

test('months as a spreadsheet writes them back', () => {
  assert.equal(monthOf('Sep-26'), '2026-09');
  assert.equal(monthOf('Sep 2026'), '2026-09');
  assert.equal(monthOf('9/2026'), '2026-09');
  assert.equal(monthOf('9/30/26'), '2026-09');
  assert.equal(monthOf('Foo-26'), '');
});
test('a sheet saved from a spreadsheet (zeros dropped, month turned into a date) still reads', () => {
  const permit = { npdes: 'PA0000001', limits: [{ id: 'PA0000001/001/00300/1/IB', unit: 'mg/L', qualifier: '>=', limit: 5 }] };
  const csv = 'outfall,parameter,location,statistic,month,value\n1,300,1,IB,Sep-26,6.1\n';
  const r = parseReport(csv, permit);
  assert.equal(r.skipped.length, 0);
  assert.equal(r.rows[0].limitId, 'PA0000001/001/00300/1/IB');
  assert.equal(r.month, '2026-09');
});
