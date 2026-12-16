// Permit-quarter agreement with EPA's quarterly flag (QNCR HLRNC E or X), as
// data-pipeline/s1-multiyear.py scores it. Positive: E, X. Negative: N, V. Any other code
// (or no row) leaves the quarter out.

import { quarterStart, previousQuarter } from '../engine/calendar.js';
import { pyRound } from './py-compat.js';

const FLAG = new Set(['E', 'X']);
const CLEAR = new Set(['N', 'V']);

/**
 * @param {Iterable<string>} keys "permit|yq"
 * @param {Map<string, string>} qncr
 * @param {Set<string>} ours "permit|yq" we read as flagged
 */
export function score(keys, qncr, ours) {
  let tp = 0, fn = 0, fp = 0, tn = 0;
  for (const k of keys) {
    const h = qncr.get(k) ?? '?';
    const o = ours.has(k);
    if (FLAG.has(h)) { if (o) tp++; else fn++; } else if (CLEAR.has(h)) { if (o) fp++; else tn++; }
  }
  const n = tp + fn + fp + tn;
  if (!n) return { n: 0 };
  const po = (tp + tn) / n;
  const pe = ((tp + fn) * (tp + fp) + (tn + fp) * (tn + fn)) / n / n;
  return {
    n, tp, fn, fp, tn,
    agree: pyRound(po, 3),
    never_flagged: pyRound((fp + tn) / n, 3),
    precision: pyRound(tp / Math.max(1, tp + fp), 3),
    recall: pyRound(tp / Math.max(1, tp + fn), 3),
    kappa: pyRound((po - pe) / (1 - pe), 3),
  };
}

/**
 * Flagged and reported permit-quarters for the whole state.
 * @param {Map<string, import('./engine-pass.js').PermitReading>} readings
 */
export function quarterSets(readings) {
  /** @type {Set<string>} */ const ours = new Set();
  /** @type {Set<string>} */ const have = new Set();
  for (const [p, r] of readings) {
    for (const q of r.flagged) ours.add(`${p}|${q}`);
    for (const q of r.reported) have.add(`${p}|${q}`);
  }
  return { ours, have };
}

/**
 * The full agreement block: all quarters, quarters with six months of prior data, each
 * fiscal year of that set, and what happened the quarter before each miss.
 * @param {object} a
 * @param {Map<string, import('./engine-pass.js').PermitReading>} a.readings
 * @param {Map<string, string>} a.qncr
 * @param {string[]} a.fys
 * @param {number} a.lo first month loaded
 */
export function agreement({ readings, qncr, fys, lo }) {
  const { ours, have } = quarterSets(readings);
  const lb6 = [...have].filter((k) => quarterStart(k.slice(-5)) >= lo + 6);
  /** @type {Record<string, any>} */
  const out = { pq_all: score(have, qncr, ours), pq_lookback6: score(lb6, qncr, ours) };
  for (const fy of fys) out[`pq_fy${fy}`] = score(lb6.filter((k) => k.slice(-5).startsWith(fy)), qncr, ours);
  /** @type {Record<string, number>} */
  const causes = {};
  for (const k of lb6) {
    if (!FLAG.has(qncr.get(k) ?? '') || ours.has(k)) continue;
    const prev = `${k.slice(0, -6)}|${previousQuarter(k.slice(-5))}`;
    const c = ours.has(prev) ? 'we_flagged_prev_q' : FLAG.has(qncr.get(prev) ?? '') ? 'epa_flagged_prev_q' : 'neither';
    causes[c] = (causes[c] ?? 0) + 1;
  }
  out.fn_causes_lookback6 = causes;
  return { out, ours, have, lb6 };
}
