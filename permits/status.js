// A permit's headline numbers: months to EPA's flag at a month, the limit driving it, and EPA's
// latest quarterly code. Pure: takes a bundled permit, returns plain data.
import { buildSeries, permitStatus, NO_DATA } from '../engine/permit.js';
import { monthIndex, monthKey } from '../engine/calendar.js';
import { engineInputs } from './from-bundle.js';

/** EPA quarterly codes that mean the effluent flag (significant noncompliance, effluent). */
export const EPA_FLAG_CODES = new Set(['E', 'X']);

/**
 * @param {import('./from-bundle.js').BundlePermit & { quarters?: any[][] }} p
 * @param {string} asOf "YYYY-MM"
 */
export function statusOf(p, asOf) {
  const { limits, readings } = engineInputs(p);
  const series = buildSeries(limits, readings);
  const st = permitStatus(limits, series, monthIndex(asOf));
  const driver = st.limits[0] ? limits.find((l) => l.id === st.limits[0].id) : undefined;
  const quarters = (p.quarters || []).filter((q) => q[1] && q[1].trim());
  const last = quarters[quarters.length - 1];
  return {
    npdes: p.npdes,
    asOf,
    monthsToFlag: st.monthsToFlag,
    driverLimit: driver ? driver.id : '',
    driverName: driver ? driver.name : '',
    driverOutfall: driver ? driver.outfall : '',
    epaLastFlag: last ? last[1].trim() : '',
    epaLastQuarter: last ? last[0] : '',
  };
}

/** Latest month present in a permit's values, "YYYY-MM". */
export function latestMonth(p) {
  let best = 0;
  for (const v of p.values) best = Math.max(best, monthIndex(v[1]));
  return best ? monthKey(best) : '';
}

export { NO_DATA };
