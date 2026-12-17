import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql, migrationRunner } from '@forge/sql';
import { loadPermit } from './store.js';

test('loadPermit runs the migrations before it reads report_value, and returns every reported value', async () => {
  const log = [];
  const enqueued = [];
  migrationRunner.enqueue = function enqueue(name) { enqueued.push(name); return this; };
  migrationRunner.run = async () => { log.push('migrate'); return []; };
  const rows = {
    permit: [{ npdes: 'PA0026239', name: 'Spring Creek', major: 1, full_limits: 1 }],
    limit_def: [{ id: 'L1', stat_base: 'MK', stat_desc: 'MO AVG', monthly_avg: 1, qualifier: '<=', limit_std: 22.7, unit: 'kg/d' }],
    dmr_value: [{ limit_id: 'L1', month: '2026-09', value_std: 82.2, limit_std: 22.7, qualifier: '<=', unit: 'kg/d', source: 'import' }],
    report_value: [{ limit_id: 'L1', month: '2026-09', value_std: 3.5, limit_std: 1, qualifier: '<=', unit: 'mg/L' }, { limit_id: 'L1', month: '2026-09', value_std: 82.2, limit_std: 22.7, qualifier: '<=', unit: 'kg/d' }],
  };
  sql.prepare = (q) => ({ bindParams: () => ({ execute: async () => {
    const table = Object.keys(rows).find((t) => q.includes(`FROM ${t} `)) || '';
    log.push(table || 'other');
    return { rows: rows[table] || [] };
  } }) });
  const p = await loadPermit('PA0026239');
  assert.equal(log[0], 'migrate');
  assert.ok(enqueued.includes('015-report-value'));
  assert.equal(p.values.length, 1);
  assert.deepEqual(p.reported.map((v) => [v[2], v[9]]), [[3.5, 'mg/L'], [82.2, 'kg/d']]);
});
