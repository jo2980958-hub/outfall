// Turn a bundled permit (or rows read back from Forge SQL) into the engine's inputs.
import { monthIndex } from '../engine/calendar.js';

/**
 * @typedef {object} BundlePermit
 * @property {string} npdes
 * @property {object[]} limits
 * @property {any[][]} values [limitIndex, "YYYY-MM", value, nodi, violation, rnc, received, limit, qualifier]
 */

/**
 * @param {BundlePermit} p
 * @returns {{ limits: import('../engine/permit.js').LimitDef[], readings: import('../engine/permit.js').Reading[] }}
 */
export function engineInputs(p) {
  const limits = p.limits.map((l) => /** @type {any} */ (l));
  const readings = p.values.map((v) => ({
    limitId: limits[v[0]].id,
    month: monthIndex(v[1]),
    value: v[2],
    nodi: v[3] || '',
    limit: v[7] ?? undefined,
    qualifier: v[8] ?? undefined,
  }));
  return { limits, readings };
}
