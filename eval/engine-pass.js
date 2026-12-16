// Runs the product engine over every permit read from ECHO and keeps what scoring needs:
// the quarters we read as flagged, the quarters with any reading, and the permit's
// months-to-flag at the end of every month.

import { buildSeries, flaggedQuarters, reportedQuarters, monthsToFlagTimeline } from '../engine/permit.js';
import { fiscalQuarter } from '../engine/calendar.js';

/**
 * @typedef {object} PermitReading
 * @property {Set<string>} flagged   fiscal quarters ("20261") our hindsight reading flags
 * @property {Set<string>} reported  fiscal quarters with any reading
 * @property {Map<number, number>} timeline month index -> months to flag (only months with data near)
 * @property {boolean} hasMonthlyAvg the permit has a monthly-average limit (it is in the lead-time population)
 * @property {Set<string>} breachMonthly quarters with a value over a monthly-average limit
 * @property {Set<string>} breachOther   quarters with a value over any other limit
 */

/**
 * @param {Map<string, import('./read-echo.js').PermitInput>} permits
 * @param {number} lo
 * @param {number} hi
 * @returns {Map<string, PermitReading>}
 */
export function readPermits(permits, lo, hi) {
  /** @type {Map<string, PermitReading>} */
  const out = new Map();
  for (const [p, { limits, readings }] of permits) {
    const series = buildSeries(limits, readings);
    const breachMonthly = new Set();
    const breachOther = new Set();
    for (const l of limits) {
      const s = series.get(l.id);
      if (!s) continue;
      for (const [m, r] of s) if (r.over) (l.monthlyAvg ? breachMonthly : breachOther).add(fiscalQuarter(m));
    }
    out.set(p, {
      breachMonthly,
      breachOther,
      flagged: flaggedQuarters(limits, series),
      reported: reportedQuarters(series),
      timeline: monthsToFlagTimeline(limits, series, lo, hi),
      hasMonthlyAvg: limits.some((l) => l.monthlyAvg),
    });
  }
  return out;
}
