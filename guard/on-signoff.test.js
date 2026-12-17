import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packetRecord, writeConfluence } from './on-signoff.js';

const sign = { signedBy: 'Dana Ruiz', signedAt: '2026-10-20T10:00:00.000Z', auditHash: 'ab12' };

test('signing off again keeps the earlier Confluence page until the new write lands', () => {
  const page = { id: '98304', url: 'https://example.atlassian.net/wiki/spaces/ENV/pages/98304' };
  assert.deepEqual(packetRecord(sign, page), { ...sign, page });
});
test('a first sign-off records no page yet', () => {
  assert.deepEqual(packetRecord(sign, null), sign);
  assert.equal('page' in packetRecord(sign, null), false);
});

// a stand-in for Confluence: answers in order, and records what was asked
function confluence(answers) {
  const calls = [];
  const request = async (path, init = {}) => {
    calls.push(init.method || 'GET');
    const a = answers.shift();
    return { ok: a.status < 300, status: a.status, json: async () => a.body, text: async () => JSON.stringify(a.body || {}) };
  };
  return { calls, request };
}
const data = { title: 'Certification packet · Sep 2026 · PA0026239', rows: [], reports24h: [], causes: [], permit: {} };
const previous = { id: '98304', url: 'https://example.atlassian.net/wiki/spaces/ENV/pages/98304' };
const space = async () => ({ id: '1' });

test('a failed update of a live packet page keeps that page and writes no second one', async () => {
  const c = confluence([{ status: 200, body: { status: 'current', title: data.title, version: { number: 2 } } }, { status: 500, body: {} }]);
  const r = await writeConfluence(data, previous, c.request, space);
  assert.deepEqual(c.calls, ['GET', 'PUT']);
  assert.deepEqual(r, { ...previous, notUpdated: true });
});
test('a page Confluence cannot be asked about just now is kept, not replaced', async () => {
  const c = confluence([{ status: 503 }]);
  assert.deepEqual(await writeConfluence(data, previous, c.request, space), { ...previous, notUpdated: true });
  assert.deepEqual(c.calls, ['GET']);
});
test('a deleted packet page is written again', async () => {
  const c = confluence([{ status: 404 }, { status: 200, body: { id: 5, _links: { base: 'https://x', webui: '/p/5' } } }]);
  assert.deepEqual(await writeConfluence(data, previous, c.request, space), { id: '5', url: 'https://x/p/5' });
  assert.deepEqual(c.calls, ['GET', 'POST']);
});
