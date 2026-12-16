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
