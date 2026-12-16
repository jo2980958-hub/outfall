// A value against its limit in words, worked out from the numbers the reader sees: 40,800 against
// 1,000 reads "41 times the limit", 137 against 34 reads "4 times the limit", 1.3 against 1 reads
// "30% over". Pure.
import { formatValue } from '../strip/words.js';

const shown = (n) => Number(String(formatValue(n)).replace(/,/g, ''));
const isMinimum = (q) => q === '>=' || q === '>';

/**
 * @param {{ value: number, limit: number, qualifier: string }} v
 * @returns {{ text: string, ratio: number }} ratio is how bad, comparable across values (higher is worse)
 */
export function vsLimit(v) {
  const value = shown(v.value);
  const limit = shown(v.limit);
  if (!Number.isFinite(value) || !Number.isFinite(limit) || limit === 0) return { text: '', ratio: 0 };
  if (isMinimum(v.qualifier)) {
    const pct = Math.round(((limit - value) / limit) * 100);
    return { text: `${pct}% under the minimum`, ratio: 1 + pct / 100 };
  }
  const ratio = value / limit;
  if (ratio >= 2) {
    const times = ratio >= 10 ? Math.round(ratio) : Math.round(ratio * 10) / 10;
    return { text: `${times} times the limit`, ratio };
  }
  return { text: `${Math.round((ratio - 1) * 100)}% over`, ratio };
}

/** Worst first. @template {{ value: number, limit: number, qualifier: string }} T @param {T[]} values */
export function worstFirst(values) {
  return [...values].sort((a, b) => vsLimit(b).ratio - vsLimit(a).ratio);
}

/** "at most" / "at least" before a limit. @param {string} q */
export function limitWord(q) {
  return { '<=': 'at most', '<': 'under', '>=': 'at least', '>': 'over' }[q] || '';
}
