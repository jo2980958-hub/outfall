// Every bundled permit, checked through the same paths the app takes: the board's status, the
// strip, the next report and the packet. Real EPA rows, no fixtures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { statusOf } from './status.js';
import { prepare, stripAt } from '../strip/strip-model.js';
import { assessReport } from '../reports/assess.js';
import { packetData } from '../guard/packet.js';
import { monthIndex } from '../engine/calendar.js';
import { NO_DATA } from '../engine/window.js';

const dir = new URL('./snapshot/', import.meta.url);
const index = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8'));
const reports = JSON.parse(readFileSync(new URL('reports.json', dir), 'utf8'));
const permits = readdirSync(new URL('chunks/', dir)).sort().flatMap((f) => JSON.parse(readFileSync(new URL(`chunks/${f}`, dir), 'utf8')).permits);

test('snapshot index matches the chunks', () => {
  assert.equal(permits.length, index.permits);
  assert.equal(permits.reduce((n, p) => n + p.values.length, 0), index.values);
  assert.equal(new Set(permits.map((p) => p.npdes)).size, permits.length);
});

test('casebook permits load first', () => {
  for (const id of index.casebook) assert.ok(permits.slice(0, 10).some((p) => p.npdes === id), id);
});

for (const p of permits) {
  test(`${p.npdes}: board status equals the strip at the snapshot month`, () => {
    const st = statusOf(p, index.through);
    const m = prepare(p);
    const at = monthIndex(index.through);
    if (st.monthsToFlag === NO_DATA) {
      assert.ok(at > m.last || stripAt(m, at).rows.length === 0);
      return;
    }
    const s = stripAt(m, at);
    assert.equal(s.monthsToFlag, st.monthsToFlag);
    assert.equal(s.driver.limit.id, s.rows[0].limit.id);
    assert.ok(s.rows.some((r) => r.monthsToFlag === st.monthsToFlag && r.limit.name === st.driverName));
  });

  if (reports[p.npdes]) {
    test(`${p.npdes}: the next report maps onto the permit's limits and moves the count by the arithmetic`, () => {
      const r = reports[p.npdes];
      const rows = r.rows.map((v) => ({ limitId: r.limits[v[0]], month: v[1], value: v[2], nodi: v[3] || '', limit: v[7], qualifier: v[8] }));
      const ids = new Set(p.limits.map((l) => l.id));
      for (const row of rows) assert.ok(ids.has(row.limitId), row.limitId);
      const a = assessReport(p, rows, []);
      assert.equal(a.month, '2026-09');
      // one month can move the count down by at most 2 (two far-over months is the floor)
      if (a.before !== NO_DATA && a.after !== NO_DATA) assert.ok(a.after >= Math.max(0, a.before - 2));
      for (const g of a.groups) assert.ok(g.values.length >= 1);
      const d = packetData({ ...p, values: [...p.values, ...r.rows] }, '2026-09', { items: [], signedBy: 't', signedAt: 't', auditHash: 'h', monthsToFlag: a.after });
      assert.equal(d.overCount, a.over.length);
    });
  }
}
