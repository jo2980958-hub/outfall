import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAUSES, checkCause, checkNote, check24hRecord, missing24h } from './record-checks.js';

const when = { month: '2026-09', today: '2026-10-20' };

test('a listed cause passes, anything else is refused', () => {
  assert.equal(checkCause(CAUSES[0]), CAUSES[0]);
  assert.throws(() => checkCause('aliens'), /listed causes/);
  assert.throws(() => checkCause(undefined), /listed causes/);
});
test('a note is trimmed and must say something', () => {
  assert.equal(checkNote('  Clarifier upset   after storm flow '), 'Clarifier upset after storm flow');
  assert.throws(() => checkNote(''), /short note/);
  assert.throws(() => checkNote('ok'), /short note/);
  assert.throws(() => checkNote(null), /short note/);
  assert.throws(() => checkNote('x'.repeat(501)), /under 500/);
});
test('a full 24-hour record passes and is cleaned', () => {
  assert.deepEqual(check24hRecord({ phonedOn: '2026-09-04', writtenOn: '2026-09-08', reference: '  DEP  call 4471 ' }, when),
    { phonedOn: '2026-09-04', writtenOn: '2026-09-08', reference: 'DEP call 4471' });
});
test('a partial record is allowed', () => {
  assert.deepEqual(check24hRecord({ phonedOn: '2026-09-04' }, when), { phonedOn: '2026-09-04', writtenOn: '', reference: '' });
});
test('dates must be real days', () => {
  assert.throws(() => check24hRecord({ phonedOn: '2026-09-31' }, when), /date phoned is not a date/);
  assert.throws(() => check24hRecord({ writtenOn: '4 Sept' }, when), /written report went is not a date/);
});
test('dates cannot be before the month of the breach or in the future', () => {
  assert.throws(() => check24hRecord({ phonedOn: '2026-08-31' }, when), /before Sep 2026, the month of the breach/);
  assert.throws(() => check24hRecord({ writtenOn: '2026-10-21' }, when), /in the future/);
  assert.doesNotThrow(() => check24hRecord({ writtenOn: '2026-10-20' }, when));
});
test('the written report cannot predate the phone call', () => {
  assert.throws(() => check24hRecord({ phonedOn: '2026-09-08', writtenOn: '2026-09-04' }, when), /before the phone call/);
});
test('the reference has a length cap', () => {
  assert.throws(() => check24hRecord({ reference: 'r'.repeat(121) }, when), /under 120/);
});
test('missing fields are named in form order', () => {
  assert.deepEqual(missing24h(null), ['phone date', 'written date', 'reference']);
  assert.deepEqual(missing24h({ phonedOn: '2026-09-04', reference: 'x' }), ['written date']);
  assert.deepEqual(missing24h({ phonedOn: 'a', writtenOn: 'b', reference: 'c' }), []);
});

test('the written report is due within 5 days of the call', async () => {
  const { writtenLate } = await import('./record-checks.js');
  assert.equal(writtenLate({ phonedOn: '2026-09-04', writtenOn: '2026-09-09' }), 0);
  assert.equal(writtenLate({ phonedOn: '2026-09-04', writtenOn: '2026-09-12' }), 3);
  assert.equal(writtenLate({ phonedOn: '2026-09-04', writtenOn: '' }), 0);
  assert.equal(writtenLate({ phonedOn: '2026-09-28', writtenOn: '2026-10-05' }), 2);
});
