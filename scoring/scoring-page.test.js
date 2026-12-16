import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const card = JSON.parse(readFileSync(new URL('./scorecard.json', import.meta.url), 'utf8'));

// The drawer's arithmetic, restated here without the JSX module.
test('warned share without Missouri is about 53%', () => {
  const rows = card.held.filter((r) => r.state !== 'MO');
  const share = rows.reduce((n, r) => n + r.warned, 0) / rows.reduce((n, r) => n + r.newFlags, 0);
  assert.equal(Math.round(share * 100), 53);
});
test('pooled figures match the frozen evaluation', () => {
  assert.equal(card.pooled.kappa, 0.75);
  assert.equal(Math.round(card.pooled.shareWarned * 100), 71);
  assert.equal(Math.round(card.pooled.warningPrecision * 100), 32);
  assert.equal(card.extra.epa_flags_next_q, 913);
});
test('per-state warned range is Michigan 38% to Missouri 90%', () => {
  const s = [...card.held].sort((a, b) => a.shareWarned - b.shareWarned);
  assert.equal(s[0].state, 'MI');
  assert.equal(Math.round(s[0].shareWarned * 100), 38);
  assert.equal(s[s.length - 1].state, 'MO');
  assert.equal(Math.round(s[s.length - 1].shareWarned * 100), 90);
});
