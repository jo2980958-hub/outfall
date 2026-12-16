// A permit's limits, read together. Only monthly-average limits count towards EPA's flag
// in the headline reading (the Category I effluent criteria are written for them).

import { addReading, monthsToFlag, breachInFlaggedWindow, NO_DATA, WINDOW } from './window.js';
import { isQualifier } from './limits.js';
import { fiscalQuarter } from './calendar.js';

/**
 * @typedef {object} LimitDef
 * @property {string} id          stable id of the limit (permit/outfall/parameter/location/statistic)
 * @property {string} outfall     permitted feature number, e.g. "001"
 * @property {string} parameter   EPA parameter code
 * @property {string} name        parameter description
 * @property {string} location    monitoring location code
 * @property {boolean} monthlyAvg statistical base is a monthly average
 * @property {string} qualifier   "<=", "=", "<", ">=", ">"
 * @property {number} limit       limit in standard units
 * @property {string} unit
 * @property {string} group       "1", "2" or ""
 */

/**
 * @typedef {object} Reading
 * @property {string} limitId
 * @property {number} month       month index
 * @property {number | null} value standard units; null when nothing was reported
 * @property {string} [nodi]      no-data indicator; a coded value is never a breach
 * @property {string} [qualifier] the limit in force for this report, when it differs from the
 *                                LimitDef (seasonal or modified limits share one series)
 * @property {number} [limit]     as above, the limit value in force for this report
 */

/**
 * Build one series per limit. Readings without a number, with a no-data code, or on a
 * limit whose qualifier is unknown are skipped, as EPA's own comparison does.
 * @param {LimitDef[]} limits
 * @param {Reading[]} readings
 * @returns {Map<string, import('./window.js').Series>}
 */
export function buildSeries(limits, readings) {
  const byId = new Map(limits.map((l) => [l.id, l]));
  /** @type {Map<string, import('./window.js').Series>} */
  const out = new Map(limits.map((l) => [l.id, new Map()]));
  for (const r of readings) {
    const l = byId.get(r.limitId);
    if (!l || r.value === null || r.value === undefined || r.nodi) continue;
    const qualifier = r.qualifier ?? l.qualifier;
    const limit = r.limit ?? l.limit;
    if (!isQualifier(qualifier) || !Number.isFinite(limit)) continue;
    addReading(/** @type {import('./window.js').Series} */ (out.get(l.id)), r.month, qualifier, limit, r.value);
  }
  return out;
}

/**
 * @param {import('./window.js').Series} s
 * @param {number} month
 */
function hasDataNear(s, month) {
  for (let k = month - WINDOW + 1; k <= month; k++) if (s.has(k)) return true;
  return false;
}

/**
 * Months to EPA's flag for each monthly-average limit, and the permit's minimum.
 * @param {LimitDef[]} limits
 * @param {Map<string, import('./window.js').Series>} series
 * @param {number} month
 */
export function permitStatus(limits, series, month) {
  let min = NO_DATA;
  /** @type {{ id: string, monthsToFlag: number }[]} */
  const perLimit = [];
  for (const l of limits) {
    if (!l.monthlyAvg) continue;
    const s = series.get(l.id);
    if (!s || !hasDataNear(s, month)) continue;
    const n = monthsToFlag(s, l.group, month);
    perLimit.push({ id: l.id, monthsToFlag: n });
    if (n < min) min = n;
  }
  perLimit.sort((a, b) => a.monthsToFlag - b.monthsToFlag);
  return { month, monthsToFlag: min, limits: perLimit };
}

/**
 * Our reading of each fiscal quarter: flagged when any monthly-average breach in it sits in a
 * six-month window that meets the arithmetic. Hindsight reading, used to score against EPA.
 * @param {LimitDef[]} limits
 * @param {Map<string, import('./window.js').Series>} series
 * @returns {Set<string>} flagged fiscal quarters ("20261")
 */
export function flaggedQuarters(limits, series) {
  const out = new Set();
  for (const l of limits) {
    if (!l.monthlyAvg) continue;
    const s = series.get(l.id);
    if (!s) continue;
    for (const [m, r] of s) {
      if (r.over && breachInFlaggedWindow(s, l.group, m)) out.add(fiscalQuarter(m));
    }
  }
  return out;
}

/**
 * Quarters with any reading at all (the scoring denominator, as the spike counted it).
 * @param {Map<string, import('./window.js').Series>} series
 */
export function reportedQuarters(series) {
  const out = new Set();
  for (const s of series.values()) for (const m of s.keys()) out.add(fiscalQuarter(m));
  return out;
}

/**
 * The permit's months-to-flag at the end of every month in [from, to].
 * @param {LimitDef[]} limits
 * @param {Map<string, import('./window.js').Series>} series
 * @param {number} from
 * @param {number} to
 * @returns {Map<number, number>}
 */
export function monthsToFlagTimeline(limits, series, from, to) {
  const out = new Map();
  for (let m = from; m <= to; m++) {
    const st = permitStatus(limits, series, m);
    if (st.limits.length) out.set(m, st.monthsToFlag);
  }
  return out;
}

export { NO_DATA };
