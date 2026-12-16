// Hash-chained audit trail: every import, override, sign-off and packet is a row whose hash
// covers the row before it. guard/verify.html re-checks a chain offline.
import { createHash } from 'node:crypto';
import { sql } from '@forge/sql';

/** @param {string} prev @param {number} at @param {string} kind @param {string} npdes @param {string} detail */
export function chainHash(prev, at, kind, npdes, detail) {
  return createHash('sha256').update(`${prev}|${at}|${kind}|${npdes}|${detail}`).digest('hex');
}

/**
 * @param {string} kind
 * @param {string} npdes
 * @param {unknown} detail
 */
export async function appendAudit(kind, npdes, detail) {
  const last = (await sql.executeRaw('SELECT hash FROM audit ORDER BY seq DESC LIMIT 1')).rows[0];
  const prev = last ? last.hash : '0'.repeat(64);
  const at = Date.now();
  const text = JSON.stringify(detail);
  const hash = chainHash(prev, at, kind, npdes, text);
  await sql.prepare('INSERT INTO audit (at_ms, kind, npdes, detail, prev_hash, hash) VALUES (?, ?, ?, ?, ?, ?)')
    .bindParams(at, kind, npdes, text, prev, hash).execute();
  return { hash, prev, at };
}

/** @param {string} npdes */
export async function auditFor(npdes) {
  return (await sql.prepare('SELECT seq, at_ms, kind, npdes, detail, prev_hash, hash FROM audit WHERE npdes = ? ORDER BY seq').bindParams(npdes).execute()).rows;
}

/** Re-check a list of rows (each with prev_hash and hash); returns the first broken seq or null. */
export function verifyChain(rows) {
  for (const r of rows) {
    if (chainHash(r.prev_hash, Number(r.at_ms), r.kind, r.npdes, r.detail) !== r.hash) return r.seq;
  }
  return null;
}
