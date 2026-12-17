import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packetData, packetStorage, packetHtml, monthRows } from './packet.js';
import { worstPerMonth } from '../reports/assess.js';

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

// Spring Creek after its September report is added, stored as add-report.js stores it
const allPermits = [0, 1, 2].flatMap((i) => JSON.parse(readFileSync(new URL(`../permits/snapshot/chunks/c00${i}.json`, import.meta.url), 'utf8')).permits);
const spring = allPermits.find((p) => p.npdes === 'PA0026239');
const rep = JSON.parse(readFileSync(new URL('../permits/snapshot/reports.json', import.meta.url), 'utf8')).PA0026239;
const sept = rep.rows.map((v) => ({ limitId: rep.limits[v[0]], month: v[1], value: v[2], nodi: v[3] || '', limit: v[7], qualifier: v[8], unit: v[9] }));
const idx = new Map(spring.limits.map((l, i) => [l.id, i]));
const asRow = (r) => [idx.get(r.limitId), r.month, r.value, r.nodi, '', '', '', r.limit, r.qualifier, r.unit, 'import'];
const springAfter = { ...spring, values: [...spring.values, ...worstPerMonth(sept, spring).map(asRow)], reported: worstPerMonth(sept, spring, true).map(asRow) };

test('the packet lists every value the lab reported: concentration and load both', () => {
  const d = packetData(springAfter, '2026-09', ctx);
  assert.equal(d.rows.length, sept.length);
  assert.equal(sept.length, 33);
  const ammonia = d.rows.filter((r) => r.parameter === '00610' && r.stat === 'monthly average');
  assert.deepEqual(ammonia.map((r) => [r.value, r.unit, r.limit]).sort(), [[3.5, 'mg/L', 1], [82.17399931, 'kg/d', 22.69999981]].sort());
  assert.match(packetStorage(d), /Every value against its limit \(33 values/);
});

test('a month with no added report lists the values EPA holds', () => {
  assert.equal(monthRows(springAfter, '2026-08').length, spring.values.filter((v) => v[1] === '2026-08').length);
});

test('the guard expects exactly the items the import opens (Spring Creek, September)', async () => {
  const { missingItems } = await import('./signoff-rules.js');
  const { assessReport } = await import('../reports/assess.js');
  const a = assessReport(spring, sept, ['74055']);
  const opened = a.groups.flatMap((g) => [{ kind: 'over', outfall: g.outfall, parameter: g.parameter }, ...(g.needs24h ? [{ kind: '24h', outfall: g.outfall, parameter: g.parameter }] : [])]);
  assert.ok(opened.some((i) => i.kind === '24h'));
  assert.deepEqual(missingItems(monthRows(springAfter, '2026-09'), opened, ['74055']), []);
  assert.equal(missingItems(monthRows(springAfter, '2026-09'), opened.slice(1), ['74055']).length, 1);
});

test('a written report later than 5 days after the call is stated in the packet', () => {
  const late = { ...filed, phonedOn: '2025-09-03', writtenOn: '2025-09-11' };
  assert.match(packetStorage(packetData(permit, '2025-09', { ...ctx, items: [over, late] })), /written report went 8 days after the call; 40 CFR 122\.41\(l\)\(6\)\(i\) allows 5/);
  assert.doesNotMatch(packetStorage(packetData(permit, '2025-09', ctx)), /days after the call/);
});
