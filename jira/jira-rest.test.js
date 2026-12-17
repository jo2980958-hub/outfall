import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchBulk } from './jira-rest.js';

const req = (kind) => ({ fields: {}, properties: [{ key: 'outfall.item', value: { kind } }] });
const kinds = ['report', 'over', '24h', 'over'];
const requests = kinds.map(req);
const issue = (n) => ({ id: String(100 + n), key: `PA26239-${n}` });

test('every item made: each issue keeps its own request', () => {
  const m = matchBulk(requests, { issues: [issue(1), issue(2), issue(3), issue(4)], errors: [] });
  assert.deepEqual(m.made.map((x) => [x.issue.key, x.request.properties[0].value.kind]), [['PA26239-1', 'report'], ['PA26239-2', 'over'], ['PA26239-3', '24h'], ['PA26239-4', 'over']]);
  assert.deepEqual(m.failed, []);
});
test('one failure in the middle does not shift the kinds after it', () => {
  const m = matchBulk(requests, { issues: [issue(1), issue(3), issue(4)], errors: [{ status: 400, failedElementNumber: 1, elementErrors: { errors: { summary: 'too long' } } }] });
  assert.deepEqual(m.made.map((x) => [x.issue.key, x.request.properties[0].value.kind]), [['PA26239-1', 'report'], ['PA26239-3', '24h'], ['PA26239-4', 'over']]);
  assert.equal(m.failed.length, 1);
  assert.equal(m.failed[0].request, requests[1]);
});
test('a failed first item (the monthly report) is not given to the next item', () => {
  const m = matchBulk(requests, { issues: [issue(2), issue(3), issue(4)], errors: [{ failedElementNumber: 0 }] });
  assert.equal(m.made.some((x) => x.request.properties[0].value.kind === 'report'), false);
  assert.equal(m.made[0].request.properties[0].value.kind, 'over');
});
test('an answer that does not add up is refused rather than guessed', () => {
  assert.throws(() => matchBulk(requests, { issues: [issue(1), issue(2)], errors: [] }), /can't tell them apart/);
});
test('an empty answer with every element failed makes nothing', () => {
  const m = matchBulk(requests.slice(0, 2), { issues: [], errors: [{ failedElementNumber: 0 }, { failedElementNumber: 1 }] });
  assert.deepEqual(m.made, []);
  assert.equal(m.failed.length, 2);
});
