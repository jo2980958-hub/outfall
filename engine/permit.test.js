import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildSeries, permitStatus, flaggedQuarters, reportedQuarters, monthsToFlagTimeline, NO_DATA,
} from './permit.js';
import { monthIndex, fiscalQuarter } from './calendar.js';

const M0 = monthIndex('2025-01');

/** @returns {import('./permit.js').LimitDef} */
function limit(/** @type {Partial<import('./permit.js').LimitDef>} */ o) {
  return {
    id: 'OH0000001|001|00530|1|MK', outfall: '001', parameter: '00530', name: 'Total suspended solids', location: '1',
    monthlyAvg: true, qualifier: '<=', limit: 30, unit: 'mg/L', group: '2', ...o,
  };
}

test('NO_DATA is re-exported for callers', () => assert.equal(NO_DATA, 99));

test('buildSeries makes one series per limit, empty when nothing usable was reported', () => {
  const a = limit({ id: 'a' });
  const b = limit({ id: 'b' });
  const s = buildSeries([a, b], [{ limitId: 'a', month: M0, value: 31 }]);
  assert.equal(s.size, 2);
  assert.equal(s.get('a').size, 1);
  assert.equal(s.get('b').size, 0);
});

test('buildSeries skips readings for unknown limits, without a number, or with a NODI code', () => {
  const a = limit({ id: 'a' });
  const s = buildSeries([a], [
    { limitId: 'zzz', month: M0, value: 40 },
    { limitId: 'a', month: M0, value: null },
    { limitId: 'a', month: M0 + 1, value: /** @type {any} */ (undefined) },
    { limitId: 'a', month: M0 + 2, value: 40, nodi: 'C' },
    { limitId: 'a', month: M0 + 3, value: 40, nodi: '' },
  ]);
  assert.deepEqual([...s.get('a').keys()], [M0 + 3]);
});

test('buildSeries skips a limit with an unknown qualifier or a limit that is not a number', () => {
  const s = buildSeries(
    [limit({ id: 'q', qualifier: '' }), limit({ id: 'n', limit: NaN })],
    [{ limitId: 'q', month: M0, value: 40 }, { limitId: 'n', month: M0, value: 40 }],
  );
  assert.equal(s.get('q').size, 0);
  assert.equal(s.get('n').size, 0);
});

test('a reading carries the limit in force: a seasonal limit change stays in one series', () => {
  // summer limit 10, winter limit 20, same permit/outfall/parameter/location/statistic
  const a = limit({ id: 'nh3', limit: 10 });
  const s = buildSeries([a], [
    { limitId: 'nh3', month: M0, value: 15, limit: 20 },
    { limitId: 'nh3', month: M0 + 1, value: 15 },
    { limitId: 'nh3', month: M0 + 2, value: 3, limit: 2, qualifier: '>=' },
    { limitId: 'nh3', month: M0 + 3, value: 3, qualifier: 'XX' },
  ]);
  const ser = s.get('nh3');
  assert.equal(ser.get(M0).over, false);
  assert.equal(ser.get(M0 + 1).over, true);
  assert.equal(ser.get(M0 + 2).over, false);
  assert.equal(ser.has(M0 + 3), false);
});

test('permitStatus: only monthly-average limits with a reading in the last six months count', () => {
  const avg = limit({ id: 'avg', group: '' });
  const max = limit({ id: 'max', monthlyAvg: false });
  const old = limit({ id: 'old' });
  const none = limit({ id: 'none' });
  const readings = [];
  for (let k = 0; k < 3; k++) readings.push({ limitId: 'avg', month: M0 + k, value: 40 });
  for (let k = 0; k < 6; k++) readings.push({ limitId: 'max', month: M0 + k, value: 99 });
  readings.push({ limitId: 'old', month: M0 - 12, value: 99 });
  const s = buildSeries([avg, max, old, none], readings);
  s.delete('none');
  const st = permitStatus([avg, max, old, none], s, M0 + 2);
  assert.deepEqual(st.limits, [{ id: 'avg', monthsToFlag: 1 }]);
  assert.equal(st.monthsToFlag, 1);
  assert.equal(st.month, M0 + 2);
});

test('permitStatus: limits sorted nearest the flag first; permit takes the minimum', () => {
  const a = limit({ id: 'a', group: '' });
  const b = limit({ id: 'b', group: '' });
  const s = buildSeries([a, b], [
    { limitId: 'a', month: M0, value: 1 },
    { limitId: 'b', month: M0, value: 40 }, { limitId: 'b', month: M0 + 1, value: 40 },
  ]);
  const st = permitStatus([a, b], s, M0 + 1);
  assert.deepEqual(st.limits.map((l) => l.id), ['b', 'a']);
  assert.deepEqual(st.limits.map((l) => l.monthsToFlag), [2, 4]);
  assert.equal(st.monthsToFlag, 2);
});

test('permitStatus with nothing reported is NO_DATA', () => {
  const st = permitStatus([limit({})], new Map(), M0);
  assert.equal(st.monthsToFlag, NO_DATA);
  assert.deepEqual(st.limits, []);
});

test('flaggedQuarters: chronic breaches flag their quarters; non-monthly limits never flag', () => {
  const avg = limit({ id: 'avg', group: '' });
  const max = limit({ id: 'max', monthlyAvg: false, group: '' });
  const start = monthIndex('2025-08'); // Aug-Nov 2025: FY2025 Q4 and FY2026 Q1
  const readings = [];
  for (let k = 0; k < 4; k++) {
    readings.push({ limitId: 'avg', month: start + k, value: 31 });
    readings.push({ limitId: 'max', month: start + 12 + k, value: 99 });
  }
  readings.push({ limitId: 'avg', month: start + 4, value: 1 });
  const s = buildSeries([avg, max], readings);
  assert.deepEqual([...flaggedQuarters([avg, max], s)].sort(), ['20254', '20261']);
  assert.deepEqual([...reportedQuarters(s)].sort(), ['20254', '20261', '20264', '20271']);
});

test('flaggedQuarters tolerates a limit with no series', () => {
  assert.deepEqual([...flaggedQuarters([limit({})], new Map())], []);
});

test('monthsToFlagTimeline skips months with no monthly-average data nearby', () => {
  const a = limit({ id: 'a', group: '' });
  const s = buildSeries([a], [{ limitId: 'a', month: M0, value: 40 }]);
  const tl = monthsToFlagTimeline([a], s, M0 - 2, M0 + 8);
  assert.deepEqual([...tl.keys()], [M0, M0 + 1, M0 + 2, M0 + 3, M0 + 4, M0 + 5]);
  assert.equal(tl.get(M0), 3);
  assert.equal(tl.get(M0 + 2), 3);
  assert.equal(tl.get(M0 + 3), 4); // the breach can no longer share a window with three more
});

// Golden whole permits: real DMR rows from four fiscal years, expected values from the
// Python oracle (data-pipeline/s1_multiyear.py via oracle-dump.py).
for (const st of ['OH', 'PA', 'MO', 'MI', 'CA', 'IL', 'CO']) {
  const fx = JSON.parse(readFileSync(new URL(`./fixtures/permits-${st}.json`, import.meta.url), 'utf8'));
  for (const p of fx.permits) {
    test(`real permit ${p.permit} (${st}, ${p.readings.length} readings): months to flag and quarters match the oracle`, () => {
      /** @type {import('./permit.js').LimitDef[]} */
      const limits = p.limits.map((/** @type {[string, boolean, string]} */ [id, monthlyAvg, group]) => limit({ id, monthlyAvg, group }));
      const readings = p.readings.map((/** @type {[number, number, number, string, number]} */ [li, month, value, qualifier, lim]) => ({
        limitId: p.limits[li][0], month, value, qualifier, limit: lim,
      }));
      const series = buildSeries(limits, readings);
      const tl = limits.some((l) => l.monthlyAvg) ? [...monthsToFlagTimeline(limits, series, fx.lo, fx.hi)] : [];
      assert.deepEqual(tl, p.expect.timeline);
      const flagged = flaggedQuarters(limits, series);
      const quarters = [...new Set([...reportedQuarters(series), ...flagged])].sort().map((q) => [q, flagged.has(q) ? 1 : 0]);
      assert.deepEqual(quarters, p.expect.quarters);
    });
  }
}

test('golden permits cover flagged and unflagged permits and every month of the window', () => {
  const fx = JSON.parse(readFileSync(new URL('./fixtures/permits-OH.json', import.meta.url), 'utf8'));
  const flagged = fx.permits.filter((/** @type {any} */ p) => p.expect.quarters.some((/** @type {any} */ q) => q[1]));
  assert.ok(flagged.length >= 70 && fx.permits.length - flagged.length >= 70);
  const months = new Set(fx.permits.flatMap((/** @type {any} */ p) => p.expect.timeline.map((/** @type {any} */ t) => fiscalQuarter(t[0]))));
  assert.equal(months.size, 16);
});
