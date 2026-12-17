import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packetRecord } from './on-signoff.js';

const sign = { signedBy: 'Dana Ruiz', signedAt: '2026-10-20T10:00:00.000Z', auditHash: 'ab12' };

test('signing off again keeps the earlier Confluence page until the new write lands', () => {
  const page = { id: '98304', url: 'https://example.atlassian.net/wiki/spaces/ENV/pages/98304' };
  assert.deepEqual(packetRecord(sign, page), { ...sign, page });
});
test('a first sign-off records no page yet', () => {
  assert.deepEqual(packetRecord(sign, null), sign);
  assert.equal('page' in packetRecord(sign, null), false);
});
