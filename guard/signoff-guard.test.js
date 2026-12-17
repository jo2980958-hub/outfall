import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, blockerList } from './signoff-rules.js';

const filed = { phonedOn: '2026-09-04', writtenOn: '2026-09-08', reference: 'DEP call log 4471' };

test('sign-off passes with nothing to do', () => assert.deepEqual(decide([], []), { result: true }));
test('a complete, closed 24-hour report does not block', () => assert.deepEqual(decide([{ key: 'PA26239-5', done: true, ...filed }], []), { result: true }));
test('an empty 24-hour record names every missing field and that it is open', () => {
  const d = decide([{ key: 'PA26239-5', done: false }], []);
  assert.equal(d.result, false);
  assert.equal(d.errorMessage, 'Outfall: sign-off refused. 24-hour report PA26239-5 is missing the phone date, written date and reference, and is still open. 24-hour reports: 40 CFR 122.41(l)(6). Fill these in on the Outfall panel of this work item.');
});
test('a closed record with no phone date still refuses', () => {
  assert.deepEqual(blockerList([{ key: 'PA26239-5', done: true, ...filed, phonedOn: '' }], []), ['24-hour report PA26239-5 is missing the phone date']);
});
test('a complete record left open refuses', () => {
  assert.deepEqual(blockerList([{ key: 'PA26239-5', done: false, ...filed }], []), ['24-hour report PA26239-5 is complete but still open']);
});
test('two missing fields read naturally', () => {
  assert.deepEqual(blockerList([{ key: 'A-3', done: true, phonedOn: '2026-09-04' }], []), ['24-hour report A-3 is missing the written date and reference']);
});
test('missing causes are listed', () => assert.deepEqual(blockerList([], [{ key: 'A-1' }, { key: 'A-2' }]), ['A-1 and A-2 need a cause and note']));
test('three missing causes', () => assert.deepEqual(blockerList([], [{ key: 'A-1' }, { key: 'A-2' }, { key: 'A-4' }]), ['A-1, A-2 and A-4 need a cause and note']));
test('one missing cause reads in the singular', () => assert.deepEqual(blockerList([], [{ key: 'A-1' }]), ['A-1 needs a cause and note']));
test('causes alone carry no 24-hour citation', () => assert.doesNotMatch(decide([], [{ key: 'A-1' }]).errorMessage, /122\.41/));
test('both reasons together, one sentence each', () => {
  const list = blockerList([{ key: 'A-9', done: false, ...filed }], [{ key: 'A-1' }]);
  assert.equal(list.length, 2);
  assert.match(decide([{ key: 'A-9', done: false, ...filed }], [{ key: 'A-1' }]).errorMessage, /still open\. A-1 needs a cause and note\. 24-hour reports/);
});
test('the validator answer carries nothing but result and message', () => {
  assert.deepEqual(Object.keys(decide([{ key: 'A-9', done: false }], [])).sort(), ['errorMessage', 'result']);
});

// fail closed when Jira can't be read
import { failedRead, guardInputs } from './signoff-rules.js';

const httpError = (status) => Object.assign(new Error(`Jira GET -> ${status}`), { status });

test('only a 404 reads as a deleted item', () => {
  assert.equal(failedRead(httpError(404)).status, 'Deleted');
  assert.equal(failedRead(httpError(404)).done, true);
});
test('a rate limit, a server error or a network failure is unreadable, never done', () => {
  for (const e of [httpError(429), httpError(500), httpError(503), new Error('socket hang up'), undefined]) {
    const s = failedRead(e);
    assert.equal(s.status, 'Unreadable');
    assert.equal(s.done, false);
    assert.equal(s.unreadable, true);
  }
});
test('an over-the-limit item Jira throttled refuses sign-off with a plain message', () => {
  const items = [{ issue_key: 'PA26239-11', kind: 'over' }];
  const { reports24h, noCause, unreadable } = guardInputs(items, new Map([['PA26239-11', failedRead(httpError(429))]]));
  assert.deepEqual(unreadable, [{ key: 'PA26239-11' }]);
  assert.deepEqual(decide(reports24h, noCause, unreadable), { result: false,
    errorMessage: "Outfall couldn't read PA26239-11 just now, so it can't confirm this report is ready. Try again in a minute." });
});
test('an unreadable item refuses even when its cause is on record', () => {
  const items = [{ issue_key: 'A-1', kind: 'over', cause: 'storm', note: 'heavy rain' }, { issue_key: 'A-2', kind: '24h', phoned_on: '2026-09-04', written_on: '2026-09-08', report_ref: 'x' }];
  const status = new Map([['A-1', failedRead(httpError(503))], ['A-2', failedRead(new Error('timeout'))]]);
  const g = guardInputs(items, status);
  assert.equal(decide(g.reports24h, g.noCause, g.unreadable).result, false);
  assert.deepEqual(blockerList(g.reports24h, g.noCause, g.unreadable), ["Outfall couldn't read A-1 and A-2 just now, so it can't confirm this report is ready. Try again in a minute"]);
});
test('deleting a 24-hour report does not clear it: the report is still owed', () => {
  const items = [{ issue_key: 'A-2', kind: '24h' }, { issue_key: 'A-3', kind: '24h' }];
  const status = new Map([['A-2', failedRead(httpError(404))], ['A-3', { status: 'To Do', done: false }]]);
  const g = guardInputs(items, status);
  assert.deepEqual(g.unreadable, []);
  assert.deepEqual(g.reports24h.map((r) => r.key), ['A-2', 'A-3']);
  assert.equal(decide(g.reports24h, g.noCause, g.unreadable).result, false);
  assert.equal(blockerList(g.reports24h, g.noCause)[0], '24-hour report A-2 was deleted from Jira but is still owed: it is missing the phone date, written date and reference');
});
test('a deleted 24-hour report with its record filled in no longer blocks', () => {
  const items = [{ issue_key: 'A-2', kind: '24h', phoned_on: '2026-09-04', written_on: '2026-09-08', report_ref: 'DEP 4471' }];
  const g = guardInputs(items, new Map([['A-2', failedRead(httpError(404))]]));
  assert.deepEqual(decide(g.reports24h, g.noCause, g.unreadable), { result: true });
});
test('items read cleanly pass through unchanged', () => {
  const items = [{ issue_key: 'A-1', kind: 'over', cause: 'storm', note: 'rain' }];
  const g = guardInputs(items, new Map([['A-1', { status: 'Done', done: true }]]));
  assert.deepEqual(decide(g.reports24h, g.noCause, g.unreadable), { result: true });
});
test('deleting an over-the-limit item does not clear it: the value still needs a cause', () => {
  const items = [{ issue_key: 'A-1', kind: 'over' }];
  const g = guardInputs(items, new Map([['A-1', failedRead(httpError(404))]]));
  assert.deepEqual(g.noCause, [{ key: 'A-1' }]);
  assert.equal(decide(g.reports24h, g.noCause, g.unreadable).result, false);
});
test('a deleted over-the-limit item with its cause recorded no longer blocks', () => {
  const items = [{ issue_key: 'A-1', kind: 'over', cause: 'storm', note: 'heavy rain' }];
  const g = guardInputs(items, new Map([['A-1', failedRead(httpError(404))]]));
  assert.deepEqual(decide(g.reports24h, g.noCause, g.unreadable), { result: true });
});

test('a value over its limit with no work item refuses sign-off', async () => {
  const { missingItems } = await import('./signoff-rules.js');
  const rows = [
    { outfall: '001', parameter: '00610', name: 'Ammonia', stat: 'monthly average', over: true },
    { outfall: '001', parameter: '74055', name: 'Fecal coliform', stat: 'inst max', over: true },
    { outfall: '001', parameter: '00530', name: 'Total suspended solids', stat: 'monthly average', over: false },
  ];
  // Jira refused the ammonia item and the 24-hour report; fecal coliform's over item was made
  const items = [{ kind: 'over', outfall: '001', parameter: '74055' }];
  const missing = missingItems(rows, items, ['74055']);
  assert.deepEqual(missing.map((m) => [m.kind, m.parameter]), [['over', '00610'], ['24h', '74055']]);
  const d = decide([], [], [], missing);
  assert.equal(d.result, false);
  assert.match(d.errorMessage, /Ammonia at outfall 001 is over its limit but has no over-the-limit work item/);
  assert.match(d.errorMessage, /Fecal coliform at outfall 001 broke a maximum listed for 24-hour reporting but has no 24-hour report on file/);
  assert.match(d.errorMessage, /40 CFR 122\.41\(l\)\(6\)/);
  // a deleted item still counts as opened (it blocks on its own); with every item there, nothing is missing
  assert.deepEqual(missingItems(rows, [...items, { kind: 'over', outfall: '001', parameter: '00610' }, { kind: '24h', outfall: '001', parameter: '74055' }], ['74055']), []);
  // a maximum not on the 24-hour list needs no 24-hour report
  assert.deepEqual(missingItems(rows, [...items, { kind: 'over', outfall: '001', parameter: '00610' }], []), []);
});

test('a treatment upset that breaks a limit owes a 24-hour report (40 CFR 122.41(l)(6)(ii)(B))', async () => {
  const { missingItems, owed24h, guardInputs: inputs } = await import('./signoff-rules.js');
  const rows = [{ outfall: '001', parameter: '00610', name: 'Ammonia', stat: 'monthly average', over: true }];
  const upset = [{ issue_key: 'A-1', kind: 'over', outfall: '001', parameter: '00610', cause: 'Treatment upset', note: 'Nitrification lost' }];
  // no 24-hour item yet: refused, and the sentence says how to open one
  const missing = missingItems(rows, upset, []);
  assert.deepEqual(missing.map((m) => [m.kind, m.upset]), [['24h', true]]);
  const d = decide([], [], [], missing);
  assert.equal(d.result, false);
  assert.match(d.errorMessage, /Ammonia at outfall 001 broke its limit in a treatment upset, which needs a 24-hour report, and none is on file/);
  // once opened, it blocks until filled in and closed
  const items = [...upset, { issue_key: 'A-2', kind: '24h', outfall: '001', parameter: '00610' }];
  const g = inputs(items, new Map([['A-2', { status: 'To Do', done: false }]]), owed24h(rows, items, []));
  assert.deepEqual(missingItems(rows, items, []), []);
  assert.equal(decide(g.reports24h, g.noCause, g.unreadable).result, false);
  // any other cause owes none; a 24-hour item opened for an upset whose cause was changed stops blocking
  const storm = [{ ...upset[0], cause: 'Storm or high inflow' }, items[1]];
  assert.deepEqual(missingItems(rows, [storm[0]], []), []);
  const s = inputs(storm, new Map([['A-2', { status: 'To Do', done: false }]]), owed24h(rows, storm, []));
  assert.deepEqual(decide(s.reports24h, s.noCause, s.unreadable), { result: true });
});

// which items the guard checks
import { guardRoute } from './signoff-rules.js';
test('a monthly report found in the table is checked', () => assert.equal(guardRoute({ rowKind: 'report' }), 'check'));
test('any other Outfall item passes', () => assert.equal(guardRoute({ rowKind: 'over', propKind: 'over' }), 'pass'));
test('a work item Outfall knows nothing about passes', () => assert.equal(guardRoute({}), 'pass'));
test('a report whose row is gone (project renamed, record write failed) is refused, not let through', () =>
  assert.equal(guardRoute({ propKind: 'report' }), 'missing'));
test('a table error does not block items that are not reports', () => assert.equal(guardRoute({ sqlFailed: true, propKind: 'over' }), 'pass'));
test('a table error on a report fails closed', () => assert.equal(guardRoute({ sqlFailed: true, propKind: 'report' }), 'unreadable'));
test('nothing readable at all fails closed', () => assert.equal(guardRoute({ sqlFailed: true, propFailed: true }), 'unreadable'));
test('the table is trusted over an edited property', () => assert.equal(guardRoute({ rowKind: 'report', propKind: 'over' }), 'check'));
