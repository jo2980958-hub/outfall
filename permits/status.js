// A permit's headline numbers: months to EPA's flag at a month, the limit driving it, and EPA's
// latest quarterly code. Pure: takes a bundled permit, returns plain data.
import { buildSeries, permitStatus, NO_DATA } from '../engine/permit.js';
import { monthIndex, monthKey } from '../engine/calendar.js';
import { engineInputs } from './from-bundle.js';
import { ceilingFor } from '../strip/ceiling.js';
import { prepare, stripAt } from '../strip/strip-model.js';
import { pollutantName } from '../strip/words.js';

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
  // the same limit the permit page leads with (strip ordering), so the list and the page agree
  const view = stripAt(prepare(p), monthIndex(asOf));
  const driver = view.rows[0] && view.rows[0].monthsToFlag === st.monthsToFlag ? view.rows[0].limit
    : (st.limits[0] ? limits.find((l) => l.id === st.limits[0].id) : undefined);
  const quarters = (p.quarters || []).filter((q) => q[1] && q[1].trim());
  const last = quarters[quarters.length - 1];
  // next month's ceiling for the limit driving the count, in the unit of its latest value
  let ceiling = null;
  if (driver && st.monthsToFlag <= 1) {
    const at = monthIndex(asOf);
    const idx = p.limits.findIndex((l) => l.id === driver.id);
    const last = p.values.filter((v) => v[0] === idx && monthIndex(v[1]) <= at && v[2] !== null).sort((a, b) => (a[1] < b[1] ? -1 : 1)).pop();
    const L = last && last[7] !== null && last[7] !== undefined ? last[7] : driver.limit;
    const c = ceilingFor(series.get(driver.id), driver.group, at, driver.qualifier, L);
    ceiling = { kind: c.kind, bound: c.bound, direction: c.direction, unit: (last && last[9]) || driver.unit, pollutant: pollutantName(driver.name), month: c.next };
  }
  return {
    npdes: p.npdes,
    asOf,
    monthsToFlag: st.monthsToFlag,
    driverLimit: driver ? driver.id : '',
    driverName: driver ? driver.name : '',
    driverOutfall: driver ? driver.outfall : '',
    epaLastFlag: last ? last[1].trim() : '',
    epaLastQuarter: last ? last[0] : '',
    ceiling,
  };
}

/** Latest month present in a permit's values, "YYYY-MM". */
export function latestMonth(p) {
  let best = 0;
  for (const v of p.values) best = Math.max(best, monthIndex(v[1]));
  return best ? monthKey(best) : '';
}

export { NO_DATA };
