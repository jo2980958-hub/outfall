import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('.', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));

for (const f of files) {
  const book = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
  for (const r of book.rules) {
    test(`${book.id} ${r.id}: quote matches its SHA-256`, () => {
      assert.equal(createHash('sha256').update(r.quote).digest('hex'), r.quoteSha256);
    });
  }
}

test('far-over lines are the CFR technical review criteria', () => {
  const book = JSON.parse(readFileSync(new URL('us-cfr-123-45-appendix-a.json', dir), 'utf8'));
  const far = book.rules.find((r) => r.id === 'far-over');
  assert.deepEqual(far.lines, { 1: 1.4, 2: 1.2 });
  assert.match(far.quote, /Group I Pollutants \(TRC\) = 1\.4/);
  assert.match(far.quote, /Group II Pollutants \(TRC\) = 1\.2/);
  assert.match(far.quote, /two or more months in a six-month period/);
});

test('chronic rule is four months in six', () => {
  const book = JSON.parse(readFileSync(new URL('us-cfr-123-45-appendix-a.json', dir), 'utf8'));
  assert.match(book.rules.find((r) => r.id === 'chronic').quote, /four or more months in a six-month period/);
});

test('rule-book.js is in step with the JSON files', async () => {
  const { RULE_BOOKS } = await import('./rule-book.js');
  for (const f of files) {
    const book = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    assert.deepEqual(RULE_BOOKS.find((b) => b.id === book.id), book);
  }
});
