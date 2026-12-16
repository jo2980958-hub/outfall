// Compile eval/results into the small scorecard the app shows. Run after `npm run eval`.
// Usage: node scoring/build-scorecard.js  ->  scoring/scorecard.json
import { readFileSync, writeFileSync } from 'node:fs';

const read = (f) => JSON.parse(readFileSync(new URL(`../eval/results/${f}`, import.meta.url), 'utf8'));
const metrics = read('metrics.json');
const NAMES = { OH: 'Ohio', PA: 'Pennsylvania', MO: 'Missouri', MI: 'Michigan', CA: 'California', IL: 'Illinois', CO: 'Colorado' };

const row = (st, role, pq, lead, sv) => ({
  state: st, name: NAMES[st], role,
  n: pq.n, kappa: pq.kappa, precision: pq.precision, recall: pq.recall, agree: pq.agree, neverFlagged: pq.never_flagged,
  newFlags: lead.new_flags, warned: lead.warned_before, shareWarned: lead.share_warned, medianLead: lead.median_lead,
  meanLead: lead.mean_lead, falsePer100: lead.false_per_100, warningPrecision: lead.warning_precision, baseRate: lead.base_rate,
  leadDist: lead.lead_dist, valuePrecision: sv ? sv.precision : null, valueRecall: sv ? sv.recall : null,
});

const dev = ['OH', 'PA'].map((st) => {
  const r = read(`${st}.json`);
  return row(st, 'built on', r.pq_lookback6, r.lead_all_complete_quarters, r.single_value_vs_e90);
});
const held = metrics.pooled.states.map((st) => {
  const r = metrics.per_state[st];
  return row(st, 'never seen', r.permit_quarter, r.lead, r.single_value_vs_e90);
});
const pooled = row('5 states', 'never seen', metrics.pooled.permit_quarter, metrics.pooled.lead, metrics.pooled.single_value_vs_e90);
pooled.name = 'Five unseen states together';

const missed = {};
for (const st of metrics.pooled.states) {
  for (const [k, v] of Object.entries(metrics.per_state[st].misses_by_class.missed)) missed[k] = (missed[k] || 0) + v;
}
const extra = {};
for (const st of metrics.pooled.states) {
  for (const [k, v] of Object.entries(metrics.per_state[st].misses_by_class.false)) extra[k] = (extra[k] || 0) + v;
}

const impact = read('impact.json');
const ceiling = read('ceiling.json');
const card = {
  fiscalYears: metrics.fys, dev, held, pooled, missed, extra,
  impact: { flaggedFy2026: impact.distinct_flagged_fy2026, perQuarter: Math.round(Object.values(impact.flagged_per_quarter_fy2026).reduce((a, b) => a + b, 0) / 4), followedShare: impact.share_followed, medianPenalty: impact.median_penalty_when_any },
  ceiling: { nextReported: ceiling.heldOut.nextReported, heldInside: ceiling.heldOut.heldInside, wentPast: ceiling.heldOut.wentPast, contradictions: ceiling.all.contradictions, allNext: ceiling.all.nextReported },
  dmrRows: metrics.pooled.dmr_rows,
  command: 'npm run eval -- --state MO',
};
writeFileSync(new URL('./scorecard.json', import.meta.url), JSON.stringify(card, null, 1));
console.log(JSON.stringify({ pooled: { kappa: pooled.kappa, precision: pooled.precision, recall: pooled.recall, shareWarned: pooled.shareWarned } }));
