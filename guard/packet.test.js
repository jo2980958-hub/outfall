import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packetData, packetStorage, packetHtml, monthRows } from './packet.js';

const chunk = JSON.parse(readFileSync(new URL('../permits/snapshot/chunks/c000.json', import.meta.url), 'utf8'));
const permit = chunk.permits.find((p) => p.npdes === 'OH0026026');
const over = { key: 'OH26026-4', kind: 'over', summary: 'Over the limit · Chlorine', status: 'To Do', cause: 'Equipment or power failure',
  note: 'Dechlorination pump tripped overnight', causeBy: 'Janet Okafor', causeAt: '2026-10-02T09:12:00Z' };
const filed = { key: 'OH26026-5', kind: '24h', summary: '24-hour report on file · Chlorine maximum', status: 'Done',
  phonedOn: '2025-09-03', writtenOn: '2025-09-08', reference: 'Ohio EPA call 2219', recordBy: 'Janet Okafor' };
const ctx = { items: [over, filed], signedBy: 'Janet', signedAt: '2026-12-16T10:00Z', auditHash: 'abc', monthsToFlag: 1 };

test('packet lists every value of the month against its limit', () => {
  const d = packetData(permit, '2025-09', ctx);
  assert.ok(d.rows.length > 5);
  assert.ok(d.rows.some((r) => r.over && r.name === 'Total suspended solids'));
  assert.equal(d.overCount, d.rows.filter((r) => r.over).length);
});
test('each row prints the unit of its own value', () => {
  const rows = monthRows(permit, '2025-09');
  for (const r of rows) assert.ok(r.unit, `${r.name} has a unit`);
  const v = permit.values.find((x) => x[1] === '2025-09' && x[9]);
  if (v) assert.ok(rows.some((r) => r.unit === v[9]));
});
test('packet carries the 122.22(d) statement verbatim', () => {
  const d = packetData(permit, '2025-09', ctx);
  assert.match(d.statement, /^I certify under penalty of law/);
  assert.match(packetStorage(d), /fine and imprisonment for knowing violations/);
});
test('each cause carries its note and who chose it', () => {
  const html = packetStorage(packetData(permit, '2025-09', ctx));
  assert.match(html, /Cause: <strong>Equipment or power failure<\/strong>\. Note: Dechlorination pump tripped overnight\. Chosen by Janet Okafor on 2026-10-02\./);
});
test('the 24-hour report on file states the call, the letter and the reference', () => {
  const html = packetStorage(packetData(permit, '2025-09', ctx));
  assert.match(html, /24-hour reports on file/);
  assert.match(html, /Phoned: 2025-09-03\. Written report sent: 2025-09-08\. Reference: Ohio EPA call 2219\. Recorded by Janet Okafor\./);
});
test('an item with no cause says so', () => {
  const html = packetStorage(packetData(permit, '2025-09', { ...ctx, items: [{ ...over, cause: '' }] }));
  assert.match(html, /No cause recorded\./);
});
test('before sign-off the packet is a draft and says so', () => {
  const d = packetData(permit, '2025-09', { ...ctx, signedBy: '' });
  assert.equal(d.draft, true);
  assert.match(d.title, /^Draft packet · /);
  assert.match(packetStorage(d), /Draft\. Not signed off yet/);
  assert.doesNotMatch(packetStorage(d), /Signed off in Jira by/);
  assert.match(packetData(permit, '2025-09', ctx).title, /^Certification packet · /);
});
test('packet escapes text', () => {
  const html = packetHtml(packetData(permit, '2025-09', { ...ctx, items: [{ ...over, note: '<b>pump</b> & valve' }] }));
  assert.match(html, /&lt;b&gt;pump&lt;\/b&gt; &amp; valve/);
  assert.doesNotMatch(html, /<b>pump<\/b>/);
});
