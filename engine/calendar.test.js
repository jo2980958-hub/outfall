import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  monthIndex, monthKey, monthIndexFromEcho, monthLabel, fiscalQuarter, quarterStart, previousQuarter, quarterLabel,
} from './calendar.js';

// The oracle's fiscal-quarter formula (s1_multiyear.py fyq), written out again here.
/** @param {number} m */
function oracleFyq(m) {
  const y = Math.floor(m / 12);
  const mo = (m % 12) + 1;
  const fy = mo >= 10 ? y + 1 : y;
  return `${fy}${Math.floor((((mo - 10) % 12) + 12) % 12 / 3) + 1}`;
}

const EXPECTED_Q = { 1: '20262', 2: '20262', 3: '20262', 4: '20263', 5: '20263', 6: '20263', 7: '20264', 8: '20264', 9: '20264', 10: '20271', 11: '20271', 12: '20271' };
for (const [mo, q] of Object.entries(EXPECTED_Q)) {
  test(`fiscal quarter of 2026-${mo.padStart(2, '0')} is ${q}`, () => {
    assert.equal(fiscalQuarter(monthIndex(`2026-${mo.padStart(2, '0')}`)), q);
  });
}

for (let y = 2019; y <= 2028; y++) {
  test(`every month of ${y}: key round trip, ECHO date, fiscal quarter as the oracle maps it`, () => {
    for (let mo = 1; mo <= 12; mo++) {
      const key = `${y}-${String(mo).padStart(2, '0')}`;
      const i = monthIndex(key);
      assert.equal(i, y * 12 + mo - 1);
      assert.equal(monthKey(i), key);
      assert.equal(monthIndexFromEcho(`${String(mo).padStart(2, '0')}/28/${y}`), i);
      assert.equal(fiscalQuarter(i), oracleFyq(i));
      const q = fiscalQuarter(i);
      assert.ok(quarterStart(q) <= i && i < quarterStart(q) + 3, `${key} inside ${q}`);
    }
  });
}

test('quarterStart: FY2026 Q1 starts October 2025, Q2 January 2026', () => {
  assert.equal(monthKey(quarterStart('20261')), '2025-10');
  assert.equal(monthKey(quarterStart('20262')), '2026-01');
  assert.equal(monthKey(quarterStart('20263')), '2026-04');
  assert.equal(monthKey(quarterStart('20264')), '2026-07');
});

test('previousQuarter rolls Q1 back into the prior fiscal year', () => {
  assert.equal(previousQuarter('20261'), '20254');
  assert.equal(previousQuarter('20264'), '20263');
  assert.equal(previousQuarter('20232'), '20231');
});

test('previousQuarter of each quarter starts three months earlier', () => {
  for (const q of ['20231', '20232', '20233', '20234', '20241', '20262']) {
    assert.equal(quarterStart(previousQuarter(q)), quarterStart(q) - 3);
  }
});

test('labels', () => {
  assert.equal(monthLabel(monthIndex('2025-03')), 'Mar 2025');
  assert.equal(monthLabel(monthIndex('2024-12')), 'Dec 2024');
  assert.equal(quarterLabel('20261'), 'FY2026 Q1 (Oct–Dec 2025)');
  assert.equal(quarterLabel('20264'), 'FY2026 Q4 (Jul–Sep 2026)');
  assert.equal(quarterLabel('20252'), 'FY2025 Q2 (Jan–Mar 2025)');
});

test('ECHO period-end dates from real rows', () => {
  assert.equal(monthKey(monthIndexFromEcho('12/31/2024')), '2024-12');
  assert.equal(monthKey(monthIndexFromEcho('09/30/2025')), '2025-09');
  assert.equal(fiscalQuarter(monthIndexFromEcho('09/30/2025')), '20254');
  assert.equal(fiscalQuarter(monthIndexFromEcho('10/31/2025')), '20261');
});
