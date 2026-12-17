import { test } from 'node:test';
import assert from 'node:assert/strict';
import { graphObject } from './connector.js';

test('graph object carries months to flag and EPA code in plain words', () => {
  const o = graphObject({ npdes: 'OH0026026', name: 'LANCASTER WPCF', city: 'Lancaster', state: 'OH', monthsToFlag: 1, asOf: '2026-08',
    driverName: 'Chlorine, total residual', driverOutfall: '001', epaLastFlag: 'N', epaLastQuarter: '20264' }, new Date('2026-12-16T00:00:00Z'));
  assert.equal(o.id, 'outfall-OH0026026');
  assert.equal(o.displayName, "Lancaster WPCF · 1 bad month from EPA's six-month count");
  assert.match(o.description, /1 bad month from EPA's six-month count as of Aug 2026, closest limit Chlorine \(residual\) at outfall 001/);
  assert.equal(o['atlassian:document'].type.category, 'OTHER');
});

import { graph } from '@forge/teamwork-graph';
import { kvs } from '@forge/kvs';
import { sql } from '@forge/sql';
import { syncGraph } from './connector.js';

const row = (n) => ({ npdes: `OH${String(n).padStart(7, '0')}`, name: 'PLANT', city: 'X', state: 'OH', facility_type: '', major: 0, project_key: null,
  months_to_flag: 3, as_of: '2026-08', driver_name: '', driver_outfall: '', epa_last_flag: '', epa_last_quarter: '' });

test('a batch Teamwork Graph refuses is not counted as synced', async (t) => {
  t.mock.method(kvs, 'get', async () => ({ connectionId: 'c1' }));
  t.mock.method(sql, 'executeRaw', async () => ({ rows: Array.from({ length: 150 }, (_, i) => row(i)) }));
  let call = 0;
  t.mock.method(graph, 'setObjects', async () => (call++ === 0 ? { success: true } : { success: false, error: 'throttled' }));
  t.mock.method(console, 'log', () => {});
  assert.deepEqual(await syncGraph(), { synced: 100, failed: 50 });
});
test('every batch accepted: all rows synced', async (t) => {
  t.mock.method(kvs, 'get', async () => ({ connectionId: 'c1' }));
  t.mock.method(sql, 'executeRaw', async () => ({ rows: [row(1)] }));
  t.mock.method(graph, 'setObjects', async () => ({ success: true }));
  assert.deepEqual(await syncGraph(), { synced: 1 });
});
