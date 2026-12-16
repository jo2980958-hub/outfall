import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lit, tuple, batches } from './sql-text.js';

test('lit quotes strings and escapes quotes and backslashes', () => {
  assert.equal(lit("O'Neil \\ Co"), "'O''Neil \\\\ Co'");
});
test('lit maps empty, null and undefined to NULL', () => {
  for (const v of ['', null, undefined, NaN, Infinity]) assert.equal(lit(v), 'NULL');
});
test('lit keeps numbers and booleans', () => {
  assert.equal(lit(1.5), '1.5');
  assert.equal(lit(true), '1');
  assert.equal(lit(false), '0');
});
test('tuple joins literals', () => assert.equal(tuple(['a', 1, null]), "('a',1,NULL)"));
test('batches splits rows', () => {
  const b = batches('INSERT INTO t VALUES', [[1], [2], [3]], 2);
  assert.deepEqual(b, ['INSERT INTO t VALUES (1),(2)', 'INSERT INTO t VALUES (3)']);
});
