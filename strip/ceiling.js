// The monthly ceiling: the worst result next month can have without completing EPA's six-month
// count. Built on the frozen engine (it only asks monthsToFlag about hypothetical months). Pure.
import { monthsToFlag } from '../engine/window.js';
import { farOverLine } from '../engine/limits.js';

/**
 * @param {import('../engine/window.js').Series} series one limit's months so far
 * @param {string} group pollutant group "1" | "2" | ""
 * @param {number} month the last month with results
 * @param {string} qualifier limit qualifier ("<=", ">=", ...)
 * @param {number} limit the limit in force
 * @returns {{ kind: 'already' | 'limit' | 'far' | 'none', bound: number | null, direction: 'below' | 'above', next: number }}
 *   already: next month can't help, the count is met whatever it reports;
 *   limit: next month must stay within the limit itself;
 *   far: next month may be over the limit but must stay short of the far-over line;
 *   none: no single month can complete the count.
 */
export function ceilingFor(series, group, month, qualifier, limit) {
  const next = month + 1;
  const line = farOverLine(group);
  const higherIsWorse = qualifier !== '>=' && qualifier !== '>';
  const direction = higherIsWorse ? 'below' : 'above';
  const metWith = (result) => {
    const s = new Map(series);
    s.set(next, result);
    return monthsToFlag(s, group, next) === 0;
  };
  if (metWith({ over: false, pct: -1 })) return { kind: 'already', bound: null, direction, next };
  if (metWith({ over: true, pct: 0.001 })) return { kind: 'limit', bound: limit, direction, next };
  if (line !== null && metWith({ over: true, pct: line })) {
    const bound = higherIsWorse ? limit * (1 + line / 100) : limit * (1 - line / 100);
    return { kind: 'far', bound, direction, next };
  }
  return { kind: 'none', bound: null, direction, next };
}
