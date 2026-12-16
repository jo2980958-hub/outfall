import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isQualifier, isOver, overPercent, farOverLine } from './limits.js';

const realRows = JSON.parse(readFileSync(new URL('./fixtures/real-rows.json', import.meta.url), 'utf8'));

test('known qualifiers', () => {
  for (const q of ['<=', '=', '<', '>=', '>']) assert.equal(isQualifier(q), true, q);
  for (const q of ['', ' ', '=>', '<>', 'LT', '≤']) assert.equal(isQualifier(q), false, q);
});

const CASES = [
  // qualifier, limit, value, over
  ['<=', 10, 9.99, false], ['<=', 10, 10, false], ['<=', 10, 10.01, true],
  ['=', 10, 10, false], ['=', 10, 11, true], ['=', 10, 9, false],
  ['<', 10, 9.99, false], ['<', 10, 10, true], ['<', 10, 10.01, true],
  ['>=', 5, 5.01, false], ['>=', 5, 5, false], ['>=', 5, 4.99, true],
  ['>', 5, 5.01, false], ['>', 5, 5, true], ['>', 5, 4.99, true],
  ['<=', 0, 0, false], ['<=', 0, 0.001, true], ['>=', 0, 0, false], ['>=', 0, -1, true],
];
for (const [q, L, v, over] of CASES) {
  test(`isOver ${q} ${L} with ${v} -> ${over}`, () => assert.equal(isOver(/** @type {any} */ (q), /** @type {number} */ (L), /** @type {number} */ (v)), over));
}

test('isOver refuses an unknown qualifier', () => {
  assert.throws(() => isOver(/** @type {any} */ ('=>'), 1, 2), RangeError);
});

test('overPercent: upper limits count above, lower limits count below', () => {
  assert.equal(overPercent('<=', 10, 14), 40);
  assert.equal(overPercent('<=', 10, 8), -20);
  assert.equal(overPercent('>=', 5, 4), 20);
  assert.equal(overPercent('>', 5, 6), -20);
});

test('overPercent: a zero limit is infinitely far over when broken, else zero', () => {
  assert.equal(overPercent('<=', 0, 3), 1e9);
  assert.equal(overPercent('<=', 0, 0), 0);
  assert.equal(overPercent('<', 0, 0), 1e9);
  assert.equal(overPercent('>=', 0, 1), 0);
});

test('overPercent carries floating-point rounding exactly as the oracle does', () => {
  // (1.4 - 1) / 1 * 100 is 39.99999999999999 in IEEE doubles: just under the Group I line.
  assert.equal(overPercent('<=', 1, 1.4), 39.99999999999999);
  assert.equal(overPercent('<=', 100, 140), 40);
  assert.equal(overPercent('<=', 1, 1.2), 19.999999999999996);
  assert.equal(overPercent('<=', 100, 120), 20);
});

test('far-over lines by pollutant group', () => {
  assert.equal(farOverLine('1'), 40);
  assert.equal(farOverLine('2'), 20);
  assert.equal(farOverLine(''), null);
  assert.equal(farOverLine('N'), null);
});

for (const [i, r] of realRows.entries()) {
  if (!r.usable) continue;
  test(`real row ${i} (${r.kind}): ${r.permit} ${r.parameter} ${r.qualifier} ${r.limitRaw} vs ${r.valueRaw}`, () => {
    const L = Number(r.limitRaw);
    const v = Number(r.valueRaw);
    assert.equal(isOver(r.qualifier, L, v), r.over);
    assert.equal(overPercent(r.qualifier, L, v), r.pct);
  });
}
