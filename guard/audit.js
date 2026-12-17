// Hash-chained audit trail: every import, override, sign-off and packet is a row whose hash
// covers the row before it. guard/verify.html re-checks a chain offline.
import { createHash } from 'node:crypto';
import { sql } from '@forge/sql';
import { migrate } from '../permits/schema.js';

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
  await migrate();
  // each permit has its own chain, so a permit's exported record checks link by link
  const last = (await sql.prepare('SELECT hash FROM audit WHERE npdes = ? ORDER BY seq DESC LIMIT 1').bindParams(npdes).execute()).rows[0];
  const prev = last ? last.hash : '0'.repeat(64);
  const at = Date.now();
  const text = JSON.stringify(detail);
  const hash = chainHash(prev, at, kind, npdes, text);
  await sql.prepare("INSERT INTO audit (at_ms, kind, npdes, detail, prev_hash, hash, chain) VALUES (?, ?, ?, ?, ?, ?, 'permit')")
    .bindParams(at, kind, npdes, text, prev, hash).execute();
  return { hash, prev, at };
}

/** @param {string} npdes */
export async function auditFor(npdes) {
  return (await sql.prepare('SELECT seq, at_ms, kind, npdes, detail, prev_hash, hash, chain FROM audit WHERE npdes = ? ORDER BY seq').bindParams(npdes).execute()).rows;
}

/**
 * Re-check one permit's rows: each hash, and that every row on the permit's own chain points at the
 * row before it, so a removed row shows. Rows written before chains were per permit carry no `chain`
 * and are checked by hash only. Returns the first broken seq or null.
 */
export function verifyChain(rows) {
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (chainHash(r.prev_hash, Number(r.at_ms), r.kind, r.npdes, r.detail) !== r.hash) return r.seq;
    if (r.chain === 'permit' && i > 0 && r.prev_hash !== rows[i - 1].hash) return r.seq;
    if (r.chain === 'permit' && i === 0 && r.prev_hash !== '0'.repeat(64)) return r.seq;
  }
  return null;
}
