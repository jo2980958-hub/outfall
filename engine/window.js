// The six-month window EPA counts (40 CFR 123.45 Appendix A, Category I):
//   chronic: the limit exceeded in any four or more months in a six-month period;
//   technical review criteria: two or more months in a six-month period at or past the
//   "far over" line (40% Group I, 20% Group II) of a monthly-average limit.
// Everything here works on one limit's monthly series and is pure.

import { isOver, overPercent, farOverLine } from './limits.js';

/** @typedef {{ over: boolean, pct: number }} MonthResult */
/** @typedef {Map<number, MonthResult>} Series month index -> worst result that month */

export const CHRONIC_MONTHS = 4;
export const FAR_MONTHS = 2;
export const WINDOW = 6;
/** Returned when a limit has no readings near the month asked about. */
export const NO_DATA = 99;

/**
 * Add one reported value to a series. Several values in one month (resubmissions, two
 * sample points) keep the worst: over beats within, then the larger percent.
 * @param {Series} series
 * @param {number} month
 * @param {import('./limits.js').Qualifier} qualifier
 * @param {number} limit
 * @param {number} value
 */
export function addReading(series, month, qualifier, limit, value) {
  const cur = { over: isOver(qualifier, limit, value), pct: overPercent(qualifier, limit, value) };
  const prev = series.get(month);
  if (!prev || worse(cur, prev)) series.set(month, cur);
}

/** @param {MonthResult} a @param {MonthResult} b */
function worse(a, b) {
  if (a.over !== b.over) return a.over;
  return a.pct > b.pct;
}

/**
 * @param {MonthResult | undefined} r
 * @param {number | null} line
 */
function isFar(r, line) {
  return Boolean(r && r.over && line !== null && r.pct >= line);
}

/**
 * Bad months still needed, counting from the month after `month`, before this limit meets
 * EPA's arithmetic, using only data up to and including `month`.
 * 0 = the arithmetic is already met; 1 = one more bad month flags it.
 * @param {Series} series
 * @param {string} group pollutant group "1" | "2" | ""
 * @param {number} month
 * @returns {number}
 */
export function monthsToFlag(series, group, month) {
  const line = farOverLine(group);
  let best = NO_DATA;
  for (let end = month; end < month + WINDOW; end++) {
    const ahead = end - month;
    let overCount = 0;
    let farCount = 0;
    for (let k = end - WINDOW + 1; k <= month; k++) {
      const r = series.get(k);
      if (r && r.over) {
        overCount++;
        if (isFar(r, line)) farCount++;
      }
    }
    const needChronic = Math.max(0, CHRONIC_MONTHS - overCount);
    if (needChronic <= ahead) best = Math.min(best, needChronic);
    if (line !== null) {
      const needFar = Math.max(0, FAR_MONTHS - farCount);
      if (needFar <= ahead) best = Math.min(best, needFar);
    }
  }
  return best;
}

/**
 * Looking back with full hindsight: is the breach in `month` part of a six-month window that
 * meets EPA's arithmetic? This is how a quarter is read as flagged (any such month in it).
 * @param {Series} series
 * @param {string} group
 * @param {number} month
 * @returns {'chronic' | 'far' | null}
 */
export function breachInFlaggedWindow(series, group, month) {
  const here = series.get(month);
  if (!here || !here.over) return null;
  const line = farOverLine(group);
  for (let end = month; end < month + WINDOW; end++) {
    let overCount = 0;
    let farCount = 0;
    for (let k = end - WINDOW + 1; k <= end; k++) {
      const r = series.get(k);
      if (r && r.over) {
        overCount++;
        if (isFar(r, line)) farCount++;
      }
    }
    if (overCount >= CHRONIC_MONTHS) return 'chronic';
    if (line !== null && farCount >= FAR_MONTHS && isFar(here, line)) return 'far';
  }
  return null;
}

/**
 * The six cells the strip draws for the window ending at `month`.
 * @param {Series} series
 * @param {string} group
 * @param {number} month
 */
export function windowCells(series, group, month) {
  const line = farOverLine(group);
  const cells = [];
  for (let k = month - WINDOW + 1; k <= month; k++) {
    const r = series.get(k);
    cells.push({ month: k, reported: Boolean(r), over: Boolean(r && r.over), far: isFar(r, line), pct: r ? r.pct : null });
  }
  return cells;
}

/**
 * Counts in the window ending at `month`.
 * @param {Series} series
 * @param {string} group
 * @param {number} month
 */
export function windowCounts(series, group, month) {
  const cells = windowCells(series, group, month);
  return {
    over: cells.filter((c) => c.over).length,
    far: cells.filter((c) => c.far).length,
    reported: cells.filter((c) => c.reported).length,
    hasFarLine: farOverLine(group) !== null,
  };
}
