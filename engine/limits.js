// Is one reported value over its permit limit, and by how much?
// Mirrors the comparison EPA's ICIS-NPDES applies to a DMR value against an enforceable limit.

/** @typedef {'<=' | '=' | '<' | '>=' | '>'} Qualifier */

const QUALIFIERS = new Set(['<=', '=', '<', '>=', '>']);

/** @param {string} q @returns {q is Qualifier} */
export function isQualifier(q) {
  return QUALIFIERS.has(q);
}

/**
 * True when the value breaks the limit. A "<=" limit is broken by a higher value;
 * a ">=" limit (dissolved oxygen, pH minimum, percent removal) by a lower one.
 * @param {Qualifier} qualifier
 * @param {number} limit
 * @param {number} value
 */
export function isOver(qualifier, limit, value) {
  switch (qualifier) {
    case '<=':
    case '=':
      return value > limit;
    case '<':
      return value >= limit;
    case '>=':
      return value < limit;
    case '>':
      return value <= limit;
    default:
      throw new RangeError(`unknown limit qualifier ${qualifier}`);
  }
}

/**
 * How far past the limit, as a percent of the limit (EPA's EXCEEDENCE_PCT idea).
 * Negative when within. A zero limit has no percent: a breach counts as infinitely far over.
 * @param {Qualifier} qualifier
 * @param {number} limit
 * @param {number} value
 */
export function overPercent(qualifier, limit, value) {
  if (limit === 0) return isOver(qualifier, limit, value) ? 1e9 : 0;
  const gap = qualifier === '>=' || qualifier === '>' ? limit - value : value - limit;
  return (gap / limit) * 100;
}

/**
 * EPA's "far over the limit" line for a pollutant group (40 CFR 123.45 App. A, technical
 * review criteria): Group I pollutants at 40% over, Group II at 20% over. Other parameters
 * have no such line.
 * @param {string} group "1", "2" or ""
 * @returns {number | null}
 */
export function farOverLine(group) {
  if (group === '1') return 40;
  if (group === '2') return 20;
  return null;
}
