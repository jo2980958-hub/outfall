import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pyFloat, pyRound, median, mean } from './py-compat.js';

// [x, round(x, 3), round(x * 100, 1), round(x, 2)] printed by CPython 3
const ROUNDS = JSON.parse(readFileSync(new URL('./fixtures/py-round.json', import.meta.url), 'utf8'));

for (const [x, r3, r1, r2] of ROUNDS) {
  test(`pyRound(${x}) matches CPython`, () => {
    assert.equal(pyRound(x, 3), r3);
    assert.equal(pyRound(x * 100, 1), r1);
    assert.equal(pyRound(x, 2), r2);
  });
}

test('pyRound passes non-finite numbers through', () => {
  assert.equal(pyRound(Infinity, 2), Infinity);
  assert.ok(Number.isNaN(pyRound(NaN, 2)));
});

test('pyRound to zero places', () => {
  assert.equal(pyRound(2.5, 0), 2);
  assert.equal(pyRound(3.5, 0), 4);
});

const FLOATS = [
  ['1.5', 1.5], [' 2 ', 2], ['-0.25', -0.25], ['+3', 3], ['.5', 0.5], ['5.', 5], ['1e3', 1000], ['1E-2', 0.01],
  ['1_000.5', 1000.5], ['inf', Infinity], ['-Infinity', -Infinity], ['', null], ['  ', null], ['abc', null],
  ['1e', null], ['1__0', null], ['_1', null], ['1.2.3', null], ['0x10', null], ['.', null], ['--1', null],
];
for (const [s, v] of FLOATS) {
  test(`pyFloat(${JSON.stringify(s)}) is ${v}`, () => assert.equal(pyFloat(/** @type {string} */ (s)), v));
}

test('pyFloat: nan and missing fields', () => {
  assert.ok(Number.isNaN(pyFloat('NaN')));
  assert.equal(pyFloat(undefined), null);
});

test('median and mean as Python statistics', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(median([1, 1, 6, 6]), 3.5);
  assert.equal(mean([1, 2, 2, 6]), 2.75);
});
