import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titleCase, pollutantName, formatValue, monthsPhrase, stripSentence, nextBadMonth } from './words.js';

test('titleCase keeps acronyms and small words', () => {
  assert.equal(titleCase('CITY OF LANCASTER'), 'City of Lancaster');
  assert.equal(titleCase('AURORA WESTERLY WWTP'), 'Aurora Westerly WWTP');
  assert.equal(titleCase('Durez Corporation'), 'Durez Corporation');
  assert.equal(titleCase(''), '');
});
test('pollutantName shortens ECHO descriptions', () => {
  assert.equal(pollutantName('Nitrogen, ammonia total [as N]'), 'Ammonia');
  assert.equal(pollutantName('Chlorine, total residual'), 'Chlorine (residual)');
  assert.equal(pollutantName('Copper, total recoverable'), 'Copper, total recoverable');
});
test('formatValue rounds by magnitude', () => {
  assert.equal(formatValue(null), '—');
  assert.equal(formatValue(0), '0');
  assert.equal(formatValue(1571), '1,571');
  assert.equal(formatValue(226.99), '227');
  assert.equal(formatValue(28.4), '28.4');
  assert.equal(formatValue(3.5), '3.5');
  assert.equal(formatValue(0.0123), '0.012');
});
test('monthsPhrase', () => {
  assert.equal(monthsPhrase(0), 'At EPA’s count');
  assert.equal(monthsPhrase(1), '1 bad month away');
  assert.equal(monthsPhrase(2), '2 bad months away');
  assert.equal(monthsPhrase(99), 'No recent reports');
});
test('stripSentence tones', () => {
  const driver = { limit: { name: 'Chlorine, total residual', outfall: '001' }, cells: [{ over: true, far: true }, { over: true, far: true }] };
  assert.equal(stripSentence({ monthsToFlag: 1, driver, month: 24308 }).tone, 'limit');
  assert.equal(stripSentence({ monthsToFlag: 0, driver, month: 24308 }).tone, 'far');
  assert.equal(stripSentence({ monthsToFlag: 2, driver, month: 24308 }).tone, 'within');
  assert.equal(stripSentence({ monthsToFlag: 99, driver: null, month: 24308 }).tone, 'quiet');
});

test('nextBadMonth picks the rule that is one month from met', () => {
  const o = { over: true, far: false };
  const f = { over: true, far: true };
  const n = { over: false, far: false };
  assert.equal(nextBadMonth({ cells: [n, o, o, o, n, n] }), 'over the limit');
  assert.equal(nextBadMonth({ cells: [n, n, n, f, n, n] }), 'far over the limit');
});

test('EPA codes in plain English', async () => {
  const { epaCodeWords, quarterPlain, statusLozenge } = await import('./words.js');
  assert.equal(epaCodeWords('E'), 'EPA flagged it');
  assert.equal(epaCodeWords('N '), 'EPA noted a violation, no flag');
  assert.equal(epaCodeWords(''), 'No EPA code yet');
  assert.equal(quarterPlain('20261'), 'Oct–Dec 2025');
  assert.equal(statusLozenge(0).text, 'At EPA’s count');
  assert.equal(statusLozenge(1).tone, 'warning');
});
