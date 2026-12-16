// Lead time: was the warning (some monthly-average limit one bad month or less from EPA's
// arithmetic) showing before EPA's new flag? Definitions are research/epa/leadtime/leadtime.py's,
// as data-pipeline/s1-multiyear.py runs them over several fiscal years.

import { fiscalQuarter, quarterStart, previousQuarter } from '../engine/calendar.js';
import { NO_DATA } from '../engine/permit.js';
import { pyRound, median, mean } from './py-compat.js';

const FLAG = new Set(['E', 'X']);
/** Codes that hide or override the effluent reading (late report, schedule, manual). */
const MASKED = new Set(['D', 'S', 'T', 'P', 'Q', 'R']);
/** No usable code. */
const UNTRACKED = new Set([' ', 'U']);
/** A warning shows at this many months to flag or fewer. */
export const WARN_AT = 1;
/** Months looked back from the start of a quarter. */
export const LOOKBACK = 6;

/**
 * Quarters the lead-time trio is scored on: every quarter with six months of loaded data
 * before it, up to and including the quarter after the last data month ("next quarter").
 * @param {number} lo first month loaded
 * @param {number} hi last month loaded
 */
export function evalQuarters(lo, hi) {
  const qs = new Set();
  for (let m = lo; m <= hi + 1; m++) {
    const q = fiscalQuarter(m);
    if (quarterStart(q) >= lo + LOOKBACK) qs.add(q);
  }
  return { all: [...qs].sort(), next: fiscalQuarter(hi + 1) };
}

/**
 * @param {object} a
 * @param {Map<string, import('./engine-pass.js').PermitReading>} a.readings
 * @param {Map<string, string>} a.qncr
 * @param {string[]} a.quarters
 * @param {(e: { permit: string, quarter: string, newFlag: boolean, warned: boolean, lead: number | null }) => void} [a.onQuarter]
 */
export function lead({ readings, qncr, quarters, onQuarter }) {
  /** @type {number[]} */
  const leads = [];
  let caught = 0, entries = 0, fw = 0, warned = 0, tracked = 0;
  for (const [p, r] of readings) {
    if (!r.hasMonthlyAvg) continue;
    for (const yq of quarters) {
      const h = qncr.get(`${p}|${yq}`);
      const hp = qncr.get(`${p}|${previousQuarter(yq)}`);
      if (h === undefined || hp === undefined || UNTRACKED.has(h) || UNTRACKED.has(hp)) continue;
      if (FLAG.has(hp)) continue;
      if (MASKED.has(hp) || MASKED.has(h)) continue;
      tracked++;
      const q0 = quarterStart(yq);
      const hs = [];
      for (let m = q0 - LOOKBACK; m < q0; m++) hs.push(r.timeline.get(m) ?? NO_DATA);
      const warn = hs[hs.length - 1] <= WARN_AT;
      const isNew = FLAG.has(h);
      let ld = null;
      if (warn) warned++;
      if (isNew) {
        entries++;
        if (warn) {
          caught++;
          let k = hs.length - 1;
          while (k >= 0 && hs[k] <= WARN_AT) k--;
          ld = hs.length - 1 - k;
          leads.push(ld);
        }
      } else if (warn) fw++;
      if (onQuarter) onQuarter({ permit: p, quarter: yq, newFlag: isNew, warned: warn, lead: ld });
    }
  }
  /** @type {Map<number, number>} */
  const dist = new Map();
  for (const l of leads) dist.set(l, (dist.get(l) ?? 0) + 1);
  return {
    quarters,
    tracked,
    new_flags: entries,
    base_rate: pyRound(entries / Math.max(1, tracked), 3),
    warned_before: caught,
    share_warned: pyRound(caught / Math.max(1, entries), 3),
    median_lead: leads.length ? median(leads) : null,
    mean_lead: leads.length ? pyRound(mean(leads), 2) : null,
    lead_dist: [...dist.entries()].sort((a, b) => a[0] - b[0]),
    warnings: warned,
    warning_precision: pyRound(caught / Math.max(1, warned), 3),
    false_warnings: fw,
    false_per_100: pyRound((100 * fw) / Math.max(1, tracked), 1),
  };
}

/**
 * The lead-time block s1-multiyear.py prints.
 * @param {object} a
 * @param {Map<string, import('./engine-pass.js').PermitReading>} a.readings
 * @param {Map<string, string>} a.qncr
 * @param {string[]} a.fys
 * @param {number} a.lo
 * @param {number} a.hi
 */
export function leadBlock({ readings, qncr, fys, lo, hi }) {
  const { all, next } = evalQuarters(lo, hi);
  /** @type {Record<string, any>} */
  const out = {};
  out.lead_all_complete_quarters = lead({ readings, qncr, quarters: all.filter((q) => q !== next || fys.length === 1) });
  out.lead_next_quarter_only = lead({ readings, qncr, quarters: [next] });
  out.lead_rev2_window = lead({ readings, qncr, quarters: all.filter((q) => ['20253', '20254', '20261'].includes(q)) });
  for (const fy of fys) out[`lead_fy${fy}`] = lead({ readings, qncr, quarters: all.filter((q) => q.startsWith(fy)) });
  return out;
}
