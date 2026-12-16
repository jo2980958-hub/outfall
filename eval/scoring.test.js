import { test } from 'node:test';
import assert from 'node:assert/strict';
import { score, quarterSets, agreement } from './agreement.js';
import { lead, evalQuarters, leadBlock } from './lead-time.js';
import { classifyMisses, nextQuarter } from './misses.js';
import { poolAgreement, poolLead } from './pool.js';
import { monthIndex, quarterStart } from '../engine/calendar.js';

/**
 * @param {Partial<import('./engine-pass.js').PermitReading>} o
 * @returns {import('./engine-pass.js').PermitReading}
 */
function reading(o) {
  return { flagged: new Set(), reported: new Set(), timeline: new Map(), hasMonthlyAvg: true, breachMonthly: new Set(), breachOther: new Set(), ...o };
}

test('score: E/X positive, N/V negative, everything else left out', () => {
  const q = new Map([['A|20251', 'E'], ['A|20252', 'X'], ['A|20253', 'N'], ['A|20254', 'V'], ['A|20261', 'D'], ['A|20262', ' ']]);
  const ours = new Set(['A|20251', 'A|20253', 'A|20261']);
  const s = score([...q.keys(), 'A|20263'], q, ours);
  assert.deepEqual([s.tp, s.fn, s.fp, s.tn, s.n], [1, 1, 1, 1, 4]);
  assert.equal(s.kappa, 0);
  assert.equal(s.precision, 0.5);
  assert.deepEqual(score([], q, ours), { n: 0 });
});

test('score: perfect agreement is kappa 1', () => {
  const q = new Map([['A|20251', 'E'], ['A|20252', 'N']]);
  assert.equal(score(q.keys(), q, new Set(['A|20251'])).kappa, 1);
});

test('agreement: six-month lookback, per-FY blocks and miss causes', () => {
  const lo = quarterStart('20231');
  const readings = new Map([
    ['P1', reading({ reported: new Set(['20231', '20232', '20233', '20234', '20241']), flagged: new Set(['20233']) })],
  ]);
  const qncr = new Map([['P1|20231', 'E'], ['P1|20233', 'E'], ['P1|20234', 'E'], ['P1|20241', 'X'], ['P1|20232', 'N']]);
  const { out, lb6 } = agreement({ readings, qncr, fys: ['2023', '2024'], lo });
  assert.deepEqual(lb6.sort(), ['P1|20233', 'P1|20234', 'P1|20241']);
  assert.equal(out.pq_all.n, 5);
  assert.equal(out.pq_fy2023.n, 2);
  assert.equal(out.pq_fy2024.n, 1);
  assert.deepEqual(out.fn_causes_lookback6, { we_flagged_prev_q: 1, epa_flagged_prev_q: 1 });
  const { ours, have } = quarterSets(readings);
  assert.equal(ours.size, 1);
  assert.equal(have.size, 5);
});

test('evalQuarters: quarters with six months before them, plus the next one', () => {
  const lo = quarterStart('20231');
  const hi = quarterStart('20244') + 2;
  const { all, next } = evalQuarters(lo, hi);
  assert.deepEqual(all, ['20233', '20234', '20241', '20242', '20243', '20244', '20251']);
  assert.equal(next, '20251');
});

test('lead: warned, missed, false warning, and quarters left out', () => {
  const q0 = quarterStart('20252');
  const tl = new Map([[q0 - 3, 1], [q0 - 2, 0], [q0 - 1, 1]]);
  const readings = new Map([
    ['W', reading({ timeline: tl })],                       // warned 3 months, EPA flags: caught, lead 3
    ['M', reading({})],                                     // no warning, EPA flags: missed
    ['F', reading({ timeline: new Map([[q0 - 1, 0]]) })],   // warned, EPA clear: false warning
    ['C', reading({})],                                     // quiet, EPA clear
    ['X', reading({ timeline: tl })],                       // EPA already flagged before: not tracked
    ['D', reading({})],                                     // masked by D: not tracked
    ['U', reading({})],                                     // U code: not tracked
    ['Z', reading({ hasMonthlyAvg: false })],               // no monthly-average limit
  ]);
  const qncr = new Map([
    ['W|20251', 'N'], ['W|20252', 'E'], ['M|20251', 'V'], ['M|20252', 'X'], ['F|20251', 'N'], ['F|20252', 'N'],
    ['C|20251', 'N'], ['C|20252', 'V'], ['X|20251', 'E'], ['X|20252', 'E'], ['D|20251', 'N'], ['D|20252', 'D'],
    ['U|20251', 'U'], ['U|20252', 'E'], ['Z|20251', 'N'], ['Z|20252', 'E'],
  ]);
  const seen = [];
  const r = lead({ readings, qncr, quarters: ['20252'], onQuarter: (e) => seen.push(e) });
  assert.deepEqual([r.tracked, r.new_flags, r.warned_before, r.warnings, r.false_warnings], [4, 2, 1, 2, 1]);
  assert.equal(r.share_warned, 0.5);
  assert.equal(r.median_lead, 3);
  assert.deepEqual(r.lead_dist, [[3, 1]]);
  assert.equal(r.false_per_100, 25);
  assert.equal(seen.length, 4);
  const none = lead({ readings: new Map(), qncr, quarters: ['20252'] });
  assert.equal(none.median_lead, null);
  assert.equal(none.mean_lead, null);
});

test('leadBlock: the oracle\'s five windows plus each fiscal year', () => {
  const lo = quarterStart('20231');
  const hi = monthIndex('2026-09');
  const b = leadBlock({ readings: new Map(), qncr: new Map(), fys: ['2023', '2024', '2025', '2026'], lo, hi });
  assert.equal(b.lead_all_complete_quarters.quarters.length, 14);
  assert.deepEqual(b.lead_next_quarter_only.quarters, ['20271']);
  assert.deepEqual(b.lead_rev2_window.quarters, ['20253', '20254', '20261']);
  assert.deepEqual(b.lead_fy2023.quarters, ['20233', '20234']);
  const one = leadBlock({ readings: new Map(), qncr: new Map(), fys: ['2025'], lo: quarterStart('20251'), hi: quarterStart('20254') + 2 });
  assert.ok(one.lead_all_complete_quarters.quarters.includes('20261'));
});

test('misses: each cause class in precedence order', () => {
  const readings = new Map([
    ['A', reading({ breachMonthly: new Set(['20252']) })],
    ['B', reading({ breachOther: new Set(['20252']) })],
    ['C', reading({})],
    ['D', reading({})],
    ['E', reading({})],
  ]);
  const qncr = new Map([
    ['A|20252', 'E'], ['B|20252', 'X'], ['C|20252', 'E'], ['D|20252', 'E'], ['D|20251', 'X'], ['E|20252', 'E'],
    ['A|20253', 'N'], ['B|20253', 'V'], ['C|20253', 'N'], ['C|20254', 'E'], ['D|20253', 'N'],
  ]);
  const ours = new Set(['E|20251', 'A|20253', 'B|20253', 'C|20253']);
  const m = classifyMisses({ keys: [...qncr.keys(), 'E|20252'], ours, qncr, readings });
  const by = Object.fromEntries(m.map((x) => [x.key, `${x.kind}:${x.cls}`]));
  assert.equal(by['A|20252'], 'missed:monthly_breach_below_rule');
  assert.equal(by['B|20252'], 'missed:other_limit_breach_only');
  assert.equal(by['C|20252'], 'missed:no_breach_reported');
  assert.equal(by['D|20252'], 'missed:epa_flagged_prev_q');
  assert.equal(by['E|20252'], 'missed:we_flagged_prev_q');
  assert.equal(by['A|20253'], 'false:epa_flagged_prev_q');
  assert.equal(by['C|20253'], 'false:epa_flags_next_q');
  assert.equal(by['B|20253'], 'false:epa_flagged_prev_q');
  assert.equal(nextQuarter('20254'), '20261');
  assert.equal(nextQuarter('20261'), '20262');
});

test('pooling sums counts and recomputes rates', () => {
  const a = poolAgreement([{ tp: 1, fn: 1, fp: 0, tn: 2 }, { tp: 3, fn: 0, fp: 1, tn: 4 }]);
  assert.deepEqual([a.n, a.tp, a.precision, a.recall], [12, 4, 0.8, 0.8]);
  const l = poolLead([
    { tracked: 10, new_flags: 2, warned_before: 1, warnings: 3, false_warnings: 2, lead_dist: [[1, 1]] },
    { tracked: 10, new_flags: 2, warned_before: 2, warnings: 2, false_warnings: 0, lead_dist: [[2, 1], [4, 1]] },
  ]);
  assert.deepEqual([l.tracked, l.new_flags, l.warned_before, l.median_lead, l.false_per_100], [20, 4, 3, 2, 10]);
  assert.equal(l.base_rate, 0.2);
  assert.equal(l.warning_precision, 0.6);
  assert.equal(l.times_base_rate, 3);
  const empty = poolLead([{ tracked: 0, new_flags: 0, warned_before: 0, warnings: 0, false_warnings: 0, lead_dist: [] }]);
  assert.equal(empty.times_base_rate, null);
  assert.equal(empty.median_lead, null);
});
