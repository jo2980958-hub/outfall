// End-to-end check against a live development install, through the dev-only web trigger.
// Every resolver, the validator, the clerk actions, CSV rows and the error paths.
// Usage: node devtools/live-check.mjs <web-trigger-url> <admin accountId> <non-admin accountId>
import assert from 'node:assert/strict';
import { chainHash } from '../guard/audit.js';

const [url, admin, member] = process.argv.slice(2);
const results = [];
let failed = 0;

async function op(name, query = {}, body) {
  const qs = new URLSearchParams({ op: name, ...query }).toString();
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(`${url}?${qs}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    const text = await r.text();
    if (r.status === 424 || r.status === 502) { await new Promise((s) => setTimeout(s, 3000)); continue; }
    try { return JSON.parse(text); } catch { return { raw: text, status: r.status }; }
  }
  throw new Error(`${name}: platform kept failing`);
}
const call = (name, payload = {}, account = admin, issueKey) => op('resolver', {}, { call: name, payload, account, issueKey });

async function check(name, fn) {
  try {
    await fn();
    results.push(['PASS', name]);
    console.log('PASS', name);
  } catch (e) {
    failed++;
    results.push(['FAIL', name, String(e.message).slice(0, 300)]);
    console.log('FAIL', name, String(e.message).slice(0, 300));
  }
}
const jql = async (q) => (await op('jql', { jql: q })).map((r) => r[0]);
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));

const DEMO = 'PA0026239';
const KEY = 'PA26239';

// ---- read-only resolvers ----
await check('progress: loaded', async () => assert.equal((await call('progress')).state, 'loaded'));
await check('permit: known permit returns limits and values', async () => {
  const p = await call('permit', { npdes: 'oh0026026 ' });
  assert.equal(p.npdes, 'OH0026026');
  assert.ok(p.limits.length > 10 && p.values.length > 100);
});
await check('permit: unknown permit returns nothing', async () => assert.equal(await call('permit', { npdes: 'XX9999999' }), null));
await check('permit: missing payload returns nothing', async () => assert.equal(await call('permit', {}), null));
await check('board: 300 permits, worst first', async () => {
  const b = await call('board');
  assert.equal(b.length, 300);
  for (let i = 1; i < b.length; i++) assert.ok(b[i].monthsToFlag >= b[i - 1].monthsToFlag);
});
await check('next-report: September 2026 for the demo permit', async () => assert.equal((await call('next-report', { npdes: DEMO })).month, '2026-09'));
await check('next-report: unknown permit returns nothing', async () => assert.equal(await call('next-report', { npdes: 'XX1' }), null));
await check('maximum-limits: daily and instantaneous maxima only', async () => {
  const m = await call('maximum-limits', { npdes: DEMO });
  assert.ok(m.some((x) => x.parameter === '74055'));
  for (const x of m) assert.match(x.statDesc, /(DAILY|INST)\s*(MX|MAX)/i);
});
await check('rule-book: three books with hashes', async () => {
  const r = await call('rule-book');
  assert.equal(r.books.length, 3);
  assert.equal(r.snapshot.permits, 300);
});
await check('reload-seed: refused for a non-admin', async () => assert.match((await call('reload-seed', {}, member)).error, /Jira administrator/));

// ---- clerk actions ----
const clerk = (fn, body) => op('clerk', { fn }, body);
await check('clerk months_to_flag', async () => assert.equal((await clerk('monthsToFlagAction', { npdesId: 'OH0026026', month: '2025-09' })).monthsToFlag, 1));
await check('clerk months_to_flag: unknown permit says so', async () => assert.equal((await clerk('monthsToFlagAction', { npdesId: 'ZZ' })).found, false));
await check('clerk months_to_flag: bad month falls back to latest', async () => assert.equal((await clerk('monthsToFlagAction', { npdesId: 'OH0026026', month: 'sept' })).asOf, 'Aug 2026'));
await check('clerk explain_window: six months', async () => assert.equal((await clerk('explainWindowAction', { npdesId: 'OH0006769', month: '2023-06' })).months.length, 6));
await check('clerk quarter_status: Republic FY2024 Q4 differs', async () => {
  const r = await clerk('quarterStatusAction', { npdesId: 'OH0001562', quarter: '20244' });
  assert.equal(r.epaFlagged, true);
  assert.equal(r.agree, false);
});
await check('clerk quarter_status: unknown quarter', async () => assert.match((await clerk('quarterStatusAction', { npdesId: 'OH0001562', quarter: '19991' })).message, /No record/));
await check('clerk compare_with_epa', async () => assert.ok((await clerk('compareWithEpaAction', { npdesId: 'OH0001562' })).epaOnly.length >= 1));
await check('clerk signoff_ready: not a report', async () => assert.match((await clerk('signoffReadyAction', { issueKey: 'NOPE-1' })).message, /not an Outfall monthly report/));

// ---- tracking: errors first ----
await op('untrack', { npdes: DEMO });
await sleep(3000);
await check('track: unknown permit refused', async () => assert.match((await call('track', { npdes: 'XX9999999' })).error, /not in Outfall's records/));
await check('track: 24-hour list with a pollutant the permit lacks refused', async () => assert.match((await call('track', { npdes: DEMO, list24h: ['99999'] })).error, /24-hour list/));
await check('track: non-admin refused', async () => assert.match((await call('track', { npdes: DEMO, list24h: [] }, member)).error, /Jira administrator/));
await check('add-report: untracked permit refused', async () => assert.match((await call('add-report', { npdes: DEMO })).error, /Track PA0026239 in Jira/));
await check('tracked: untracked permit returns nothing', async () => assert.equal(await call('tracked', { npdes: DEMO }), null));

// ---- tracking ----
await check('track: admin creates project, outfall item, guard', async () => {
  const r = await call('track', { npdes: DEMO, list24h: ['74055'] });
  assert.equal(r.projectKey, KEY);
  assert.equal(r.guard.transition, 'Done');
  assert.ok(r.items.length >= 1);
});
await check('track: twice is idempotent', async () => assert.equal((await call('track', { npdes: DEMO, list24h: ['74055'] })).already, true));
await check('tracked: returns project and 24-hour list', async () => assert.deepEqual(await call('tracked', { npdes: DEMO }), { projectKey: KEY, list24h: ['74055'] }));

// ---- report rows: errors ----
const permit = await call('permit', { npdes: DEMO });
const lim = permit.limits.find((l) => l.monthlyAvg);
await check('add-report: unknown limit refused', async () => assert.match((await call('add-report', { npdes: DEMO, rows: [{ limitId: 'X/1', month: '2026-09', value: 1 }] })).error, /does not have/));
await check('add-report: two months refused', async () => {
  const other = permit.limits.find((l) => l.id !== lim.id);
  const r = await call('add-report', { npdes: DEMO, rows: [{ limitId: lim.id, month: '2026-09', value: 1 }, { limitId: other.id, month: '2026-10', value: 1 }] });
  assert.match(r.error, /One month per report/);
});
await check('add-report: text value refused', async () => assert.match((await call('add-report', { npdes: DEMO, rows: [{ limitId: lim.id, month: '2026-09', value: 'abc' }] })).error, /not a number/));
await check('add-report: empty report refused', async () => assert.match((await call('add-report', { npdes: DEMO, rows: [] })).error, /no values/));

// ---- report ----
let created = [];
await check('add-report: September takes months to flag from 1 to 0 and opens the work', async () => {
  const r = await call('add-report', { npdes: DEMO });
  assert.equal(r.month, '2026-09');
  assert.equal(r.before, 1);
  assert.equal(r.after, 0);
  created = r.created;
  assert.equal(created.filter((c) => c.kind === 'report').length, 1);
  assert.equal(created.filter((c) => c.kind === '24h').length, 1);
  assert.equal(created.filter((c) => c.kind === 'over').length, r.investigations);
});
await check('add-report: re-importing the same month refused, no duplicates', async () => {
  const r = await call('add-report', { npdes: DEMO });
  assert.match(r.error, /already added/);
  await sleep(2000);
  assert.equal((await jql(`issue.property[outfall.item].npdes = "${DEMO}" AND issue.property[outfall.item].kind = "report" AND issue.property[outfall.item].month = "2026-09"`)).length, 1);
});
await check('add-report: same month again as CSV rows also refused', async () => {
  assert.match((await call('add-report', { npdes: DEMO, rows: [{ limitId: lim.id, month: '2026-09', value: 1 }] })).error, /already added/);
});

const report = created.find((c) => c.kind === 'report')?.key;
const h24 = created.find((c) => c.kind === '24h')?.key;
const overs = created.filter((c) => c.kind === 'over').map((c) => c.key);

// ---- panel resolvers ----
await check('issue-item: report shows a refusal before sign-off', async () => {
  const r = await call('issue-item', {}, admin, report);
  assert.equal(r.item.kind, 'report');
  assert.equal(r.guard.result, false);
});
await check('issue-item: non-Outfall work item', async () => assert.equal((await call('issue-item', {}, admin, 'NOPE-1')).item ?? null, null));
await check('set-cause: a cause without a note refused', async () => assert.match((await call('set-cause', { cause: 'Treatment upset', note: '' }, admin, overs[0])).error, /short note/));
await check('set-cause: non-member without edit permission refused or allowed by project role', async () => {
  const r = await call('set-cause', { cause: 'Treatment upset', note: 'Checked by a member' }, member, overs[0]);
  assert.ok(r.error ? /permission/.test(r.error) : r.cause === 'Treatment upset');
});
await check('set-cause: unlisted cause refused', async () => assert.match((await call('set-cause', { cause: 'aliens' }, admin, overs[0])).error, /listed causes/));
await check('set-cause: not an over-the-limit item refused', async () => assert.match((await call('set-cause', { cause: 'Treatment upset' }, admin, report)).error, /not an over-the-limit item/));

// ---- the guard, as Jira runs it ----
await check('sign-off refused with open 24-hour report and missing causes', async () => {
  const r = await op('transition', { key: report, id: '21' });
  assert.equal(r.ok, false);
  assert.match(r.error, /sign-off refused/);
  assert.match(r.error, new RegExp(`24-hour report ${h24} is still open`));
  assert.match(r.error, /no recorded cause/);
});
await check('set-cause: recorded on every investigation', async () => {
  for (const k of overs) assert.equal((await call('set-cause', { cause: 'Treatment upset', note: 'Clarifier upset after storm flow' }, admin, k)).cause, 'Treatment upset');
});
await check('sign-off still refused while the 24-hour report is open', async () => {
  await sleep(2000);
  const r = await op('transition', { key: report, id: '21' });
  assert.equal(r.ok, false);
  assert.doesNotMatch(r.error, /no recorded cause/);
});
await check('clerk signoff_ready: blocked, tells the agent not to sign off', async () => {
  const r = await clerk('signoffReadyAction', { issueKey: report });
  assert.equal(r.ready, false);
  assert.match(r.instruction, /Do not sign off/);
});
await check('clerk open_24h_reports lists it', async () => assert.deepEqual((await clerk('open24hReportsAction', { npdesId: DEMO })).open.map((x) => x.key), [h24]));
await check('closing the 24-hour report is not blocked', async () => assert.equal((await op('transition', { key: h24, id: '21' })).ok, true));
await check('sign-off goes through', async () => {
  await sleep(2000);
  assert.equal((await op('transition', { key: report, id: '21' })).ok, true);
});
await check('packet written to Confluence and recorded on the report', async () => {
  let r;
  for (let i = 0; i < 10; i++) { await sleep(4000); r = await call('issue-item', {}, admin, report); if (r.packet?.page) break; }
  assert.ok(r.packet, 'packet property');
  assert.match(r.packet.page.url, /\/wiki\/spaces\//);
});
await check('packet download is the HTML packet', async () => {
  const r = await call('packet', {}, admin, report);
  assert.match(r.html, /I certify under penalty of law/);
  assert.match(r.html, /Every value against its limit/);
});
await check('audit trail chains', async () => {
  const r = await call('audit', {}, admin, report);
  const rows = JSON.parse(r.json);
  assert.ok(rows.length >= 4);
  for (const x of rows) assert.equal(chainHash(x.prev_hash, Number(x.at_ms), x.kind, x.npdes, x.detail), x.hash);
});
await check('clerk signoff_ready: already signed off', async () => assert.equal((await clerk('signoffReadyAction', { issueKey: report })).alreadySignedOff, true));

// ---- JQL, properties, fields (scoped by property: `project = KEY` can point at a deleted project after the dev reset) ----
await check('clerk quarter_status: summary never claims a lead for a disagreement as agreement', async () => {
  const r = await clerk('quarterStatusAction', { npdesId: 'OH0001562', quarter: '20244' });
  assert.match(r.summary, /so they differ: EPA kept its flag on/);
  assert.match(r.summary, /Separately/);
});
const until = async (fn, tries = 12) => { for (let i = 0; i < tries; i++) { try { return await fn(); } catch (e) { if (i === tries - 1) throw e; await sleep(5000); } } };
await check('JQL function: in and not in', async () => until(async () => {
  const inn = await jql(`issue.property[outfall.status].npdes = "${DEMO}" AND issue in outfallsNearFlag(0)`);
  const out = await jql(`issue.property[outfall.status].npdes = "${DEMO}" AND issue not in outfallsNearFlag(0)`);
  assert.equal(inn.length, 1);
  assert.ok(!out.includes(inn[0]));
}));
await check('JQL alias monthsToFlag', async () => until(async () => assert.equal((await jql(`issue.property[outfall.status].npdes = "${DEMO}" AND monthsToFlag <= 1`)).length, 1)));
await check('custom fields owned by this install carry the values', async () => until(async () => {
  const outfallKey = (await jql(`issue.property[outfall.item].npdes = "${DEMO}" AND issue.property[outfall.item].kind = "outfall"`))[0];
  const f = await op('fields', { key: outfallKey });
  assert.ok(f.ids.months && f.ids.epa);
  assert.equal(f.values[f.ids.months], 0);
  assert.equal(f.values[f.ids.epa], 'E');
}));

// ---- a second month from CSV rows ----
await check('add-report: October from rows opens its own report', async () => {
  const r = await call('add-report', { npdes: DEMO, rows: [{ limitId: lim.id, month: '2026-10', value: lim.limit * 0.5 }] });
  assert.equal(r.month, '2026-10');
  assert.equal(r.over, 0);
  assert.equal(r.created.length, 1);
});

console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
