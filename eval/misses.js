// Every permit-quarter where our reading and EPA's flag disagree, sorted into cause classes
// fixed in eval/PROTOCOL.md before the held-out run. Precedence is the order listed.

import { previousQuarter } from '../engine/calendar.js';

const FLAG = new Set(['E', 'X']);
const CLEAR = new Set(['N', 'V']);

/** Next fiscal quarter code. @param {string} yq */
export function nextQuarter(yq) {
  const fy = Number(yq.slice(0, 4));
  const q = Number(yq[4]);
  return q === 4 ? `${fy + 1}1` : `${fy}${q + 1}`;
}

/** Missed flags: EPA E/X, we did not flag. */
export const MISS_CLASSES = /** @type {const} */ ([
  'we_flagged_prev_q',        // our window met the arithmetic a quarter earlier and had closed
  'epa_flagged_prev_q',       // EPA's flag carried over from the previous quarter (flag persists until resolved)
  'monthly_breach_below_rule', // a monthly-average breach in the quarter, but no 4-of-6 or 2-of-6 far-over window
  'other_limit_breach_only',  // breaches only on daily-maximum or other non-monthly-average limits
  'no_breach_reported',       // no reported value over any limit in the quarter (manual or non-effluent flag)
]);

/** False flags: we flagged, EPA coded N or V. */
export const FALSE_CLASSES = /** @type {const} */ ([
  'epa_flags_next_q',         // EPA flags the permit the following quarter
  'epa_flagged_prev_q',       // EPA had flagged the previous quarter and cleared this one
  'no_epa_flag_adjacent',     // no EPA flag in the quarter before or after
]);

/**
 * @param {object} a
 * @param {Iterable<string>} a.keys "permit|yq" scored (the >= 6 months lookback set)
 * @param {Set<string>} a.ours
 * @param {Map<string, string>} a.qncr
 * @param {Map<string, import('./engine-pass.js').PermitReading>} a.readings
 */
export function classifyMisses({ keys, ours, qncr, readings }) {
  /** @type {{ key: string, cls: string, kind: 'missed' | 'false' }[]} */
  const out = [];
  for (const k of keys) {
    const h = qncr.get(k) ?? '?';
    const p = k.slice(0, -6);
    const yq = k.slice(-5);
    const prev = `${p}|${previousQuarter(yq)}`;
    const next = `${p}|${nextQuarter(yq)}`;
    if (FLAG.has(h) && !ours.has(k)) {
      const r = /** @type {import('./engine-pass.js').PermitReading} */ (readings.get(p));
      let cls;
      if (ours.has(prev)) cls = 'we_flagged_prev_q';
      else if (FLAG.has(qncr.get(prev) ?? '')) cls = 'epa_flagged_prev_q';
      else if (r.breachMonthly.has(yq)) cls = 'monthly_breach_below_rule';
      else if (r.breachOther.has(yq)) cls = 'other_limit_breach_only';
      else cls = 'no_breach_reported';
      out.push({ key: k, cls, kind: 'missed' });
    } else if (CLEAR.has(h) && ours.has(k)) {
      let cls;
      if (FLAG.has(qncr.get(next) ?? '')) cls = 'epa_flags_next_q';
      else if (FLAG.has(qncr.get(prev) ?? '')) cls = 'epa_flagged_prev_q';
      else cls = 'no_epa_flag_adjacent';
      out.push({ key: k, cls, kind: 'false' });
    }
  }
  return out;
}
