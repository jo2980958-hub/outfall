import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packetData, packetStorage, packetHtml } from './packet.js';

const chunk = JSON.parse(readFileSync(new URL('../permits/snapshot/chunks/c000.json', import.meta.url), 'utf8'));
const permit = chunk.permits.find((p) => p.npdes === 'OH0026026');
const ctx = { items: [{ key: 'OH26026-4', kind: 'over', summary: 'Over the limit · Chlorine', status: 'To Do', cause: 'Dechlorination pump failure' }], signedBy: 'Janet', signedAt: '2026-12-16T10:00Z', auditHash: 'abc', monthsToFlag: 1 };

test('packet lists every value of the month against its limit', () => {
  const d = packetData(permit, '2025-09', ctx);
  assert.ok(d.rows.length > 5);
  assert.ok(d.rows.some((r) => r.over && r.name === 'Total suspended solids'));
  assert.equal(d.overCount, d.rows.filter((r) => r.over).length);
});
test('packet carries the 122.22(d) statement verbatim', () => {
  const d = packetData(permit, '2025-09', ctx);
  assert.match(d.statement, /^I certify under penalty of law/);
  assert.match(packetStorage(d), /fine and imprisonment for knowing violations/);
});
test('packet escapes text and shows causes', () => {
  const d = packetData(permit, '2025-09', { ...ctx, items: [{ ...ctx.items[0], cause: '<b>pump</b>' }] });
  const html = packetHtml(d);
  assert.match(html, /&lt;b&gt;pump&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>pump<\/b>/);
});
