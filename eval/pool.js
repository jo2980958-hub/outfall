// Pooled held-out figures: confusion counts and lead-time counts are summed across states
// and the rates recomputed from the sums (not averaged). The pooled median lead is the median
// of every caught flag's lead across the states.

import { pyRound, median, mean } from './py-compat.js';

/** @param {{ tp: number, fn: number, fp: number, tn: number }[]} parts */
export function poolAgreement(parts) {
  const tp = sum(parts.map((p) => p.tp)), fn = sum(parts.map((p) => p.fn));
  const fp = sum(parts.map((p) => p.fp)), tn = sum(parts.map((p) => p.tn));
  const n = tp + fn + fp + tn;
  const po = (tp + tn) / n;
  const pe = ((tp + fn) * (tp + fp) + (tn + fp) * (tn + fn)) / n / n;
  return {
    n, tp, fn, fp, tn,
    agree: pyRound(po, 3),
    never_flagged: pyRound((fp + tn) / n, 3),
    precision: pyRound(tp / Math.max(1, tp + fp), 3),
    recall: pyRound(tp / Math.max(1, tp + fn), 3),
    kappa: pyRound((po - pe) / (1 - pe), 3),
  };
}

/**
 * @param {{ tracked: number, new_flags: number, warned_before: number, warnings: number,
 *           false_warnings: number, lead_dist: [number, number][] }[]} parts
 */
export function poolLead(parts) {
  const tracked = sum(parts.map((p) => p.tracked));
  const entries = sum(parts.map((p) => p.new_flags));
  const caught = sum(parts.map((p) => p.warned_before));
  const warned = sum(parts.map((p) => p.warnings));
  const fw = sum(parts.map((p) => p.false_warnings));
  /** @type {number[]} */
  const leads = [];
  for (const p of parts) for (const [l, c] of p.lead_dist) for (let i = 0; i < c; i++) leads.push(l);
  return leadFigures({ tracked, entries, caught, warned, fw, leads });
}

/**
 * The lead-time figures from raw counts, with the ratio to base rate the headline quotes.
 * @param {{ tracked: number, entries: number, caught: number, warned: number, fw: number, leads: number[] }} c
 */
export function leadFigures({ tracked, entries, caught, warned, fw, leads }) {
  /** @type {Map<number, number>} */
  const dist = new Map();
  for (const l of leads) dist.set(l, (dist.get(l) ?? 0) + 1);
  const base = entries / Math.max(1, tracked);
  const wp = caught / Math.max(1, warned);
  return {
    tracked,
    new_flags: entries,
    base_rate: pyRound(base, 3),
    warned_before: caught,
    share_warned: pyRound(caught / Math.max(1, entries), 3),
    median_lead: leads.length ? median(leads) : null,
    mean_lead: leads.length ? pyRound(mean(leads), 2) : null,
    lead_dist: [...dist.entries()].sort((a, b) => a[0] - b[0]),
    warnings: warned,
    warning_precision: pyRound(wp, 3),
    times_base_rate: base ? pyRound(wp / base, 1) : null,
    false_warnings: fw,
    false_per_100: pyRound((100 * fw) / Math.max(1, tracked), 1),
  };
}

/** @param {number[]} xs */
function sum(xs) {
  return xs.reduce((a, b) => a + b, 0);
}
