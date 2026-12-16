// The single held-out run (eval/PROTOCOL.md). For each state: score, then pool.
//   node eval/run-heldout.js [--states MO,MI,CA,IL,CO] [--out eval/results] [--misses eval/MISSES.md]
// Writes <out>/<ST>.json, <out>/metrics.json and the misses file.

import { writeFile, mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { evaluateState } from './run-eval.js';
import { classifyMisses, MISS_CLASSES, FALSE_CLASSES } from './misses.js';
import { poolAgreement, poolLead, leadFigures } from './pool.js';
import { quarterLabel } from '../engine/calendar.js';
import { pyRound } from './py-compat.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FYS = ['2023', '2024', '2025', '2026'];
const EXAMPLES = 4;

/** How a quarterly code prints: a blank code and a missing row are told apart. @param {string | undefined} h */
function code(h) {
  if (h === undefined) return 'none';
  return h.trim() === '' ? 'blank' : h;
}

/** @param {Record<string, any>} o */
function headline(o) {
  const k = o.pq_lookback6;
  const l = o.lead_all_complete_quarters;
  return {
    permit_quarter: { n: k.n, kappa: k.kappa, precision: k.precision, recall: k.recall, agree: k.agree, never_flagged: k.never_flagged, tp: k.tp, fn: k.fn, fp: k.fp, tn: k.tn },
    lead: leadFigures({
      tracked: l.tracked, entries: l.new_flags, caught: l.warned_before, warned: l.warnings, fw: l.false_warnings,
      leads: l.lead_dist.flatMap((/** @type {[number, number]} */ [v, c]) => Array(c).fill(v)),
    }),
    single_value_vs_e90: o.single_value_vs_e90,
  };
}

async function main() {
  const { values } = parseArgs({
    options: {
      states: { type: 'string', default: 'MO,MI,CA,IL,CO' },
      out: { type: 'string', default: resolve(ROOT, 'eval/results') },
      misses: { type: 'string', default: resolve(ROOT, 'eval/MISSES.md') },
      raw: { type: 'string', default: resolve(ROOT, 'data/raw') },
    },
  });
  const states = values.states.split(',');
  await mkdir(values.out, { recursive: true });
  /** @type {Record<string, any>} */
  const per = {};
  /** @type {Record<string, { key: string, cls: string, kind: string, h: string, hp: string, hn: string }[]>} */
  const misses = {};
  for (const st of states) {
    const t0 = Date.now();
    const { out, readings, qncr, agr } = await evaluateState({
      state: st, fys: FYS, raw: values.raw, qncrFile: resolve(values.raw, st, `qncr_${st}.csv.gz`), ref: resolve(ROOT, 'eval/ref'),
    });
    const a = /** @type {NonNullable<typeof agr>} */ (agr);
    const m = classifyMisses({ keys: a.lb6, ours: a.ours, qncr, readings });
    out.misses_by_class = {
      missed: Object.fromEntries(MISS_CLASSES.map((c) => [c, m.filter((x) => x.kind === 'missed' && x.cls === c).length])),
      false: Object.fromEntries(FALSE_CLASSES.map((c) => [c, m.filter((x) => x.kind === 'false' && x.cls === c).length])),
    };
    out.seconds = Math.round((Date.now() - t0) / 1000);
    await writeFile(resolve(values.out, `${st}.json`), `${JSON.stringify(out, null, 1)}\n`);
    per[st] = { dmr_rows: out.dmr_rows, ...headline(out), misses_by_class: out.misses_by_class };
    const nq = (/** @type {string} */ k) => {
      const p = k.slice(0, -6), yq = k.slice(-5);
      const fy = Number(yq.slice(0, 4)), q = Number(yq[4]);
      return `${p}|${q === 4 ? `${fy + 1}1` : `${fy}${q + 1}`}`;
    };
    const pq = (/** @type {string} */ k) => {
      const p = k.slice(0, -6), yq = k.slice(-5);
      const fy = Number(yq.slice(0, 4)), q = Number(yq[4]);
      return `${p}|${q === 1 ? `${fy - 1}4` : `${fy}${q - 1}`}`;
    };
    misses[st] = m.sort((x, y) => (x.key < y.key ? -1 : 1)).map((x) => ({
      ...x, h: code(qncr.get(x.key)), hp: code(qncr.get(pq(x.key))), hn: code(qncr.get(nq(x.key))),
    }));
    console.log(st, JSON.stringify(per[st].permit_quarter), JSON.stringify({ share: per[st].lead.share_warned, median: per[st].lead.median_lead, fp100: per[st].lead.false_per_100 }));
  }
  const pooled = {
    states,
    dmr_rows: states.reduce((s, st) => s + per[st].dmr_rows, 0),
    permit_quarter: poolAgreement(states.map((st) => per[st].permit_quarter)),
    lead: poolLead(states.map((st) => per[st].lead)),
    single_value_vs_e90: (() => {
      const e = states.map((st) => per[st].single_value_vs_e90);
      const tp = e.reduce((s, x) => s + x.tp, 0), fp = e.reduce((s, x) => s + x.fp, 0);
      const fn = e.reduce((s, x) => s + x.fn + x.e90WithoutValue, 0);
      return { tp, fp, fn, precision: pyRound(tp / Math.max(1, tp + fp), 3), recall: pyRound(tp / Math.max(1, tp + fn), 3) };
    })(),
  };
  const metrics = { fys: FYS, protocol: 'eval/PROTOCOL.md', per_state: per, pooled };
  await writeFile(resolve(values.out, 'metrics.json'), `${JSON.stringify(metrics, null, 1)}\n`);
  await writeFile(values.misses, missesMarkdown(states, per, misses, pooled));
  console.log('pooled', JSON.stringify(pooled.permit_quarter), JSON.stringify(pooled.lead));
}

/**
 * @param {string[]} states
 * @param {Record<string, any>} per
 * @param {Record<string, { key: string, cls: string, kind: string, h: string, hp: string, hn: string }[]>} misses
 * @param {Record<string, any>} pooled
 */
function missesMarkdown(states, per, misses, pooled) {
  const all = states.flatMap((st) => misses[st].map((x) => ({ ...x, st })));
  const L = [];
  L.push('# Held-out disagreements by cause');
  L.push('');
  L.push(`States ${states.join(', ')}, FY2023–FY2026, permit-quarters with at least six months of data before them. Cause classes and their order were fixed in eval/PROTOCOL.md before the run; each disagreement takes the first class that fits. Codes are EPA's quarterly HLRNC (E/X flagged, N/V not flagged; "none" = no QNCR row) for the quarter before, the quarter itself and the quarter after.`);
  L.push('');
  /** @param {'missed' | 'false'} kind @param {readonly string[]} classes @param {string} title @param {Record<string, string>} what */
  const section = (kind, classes, title, what) => {
    const total = all.filter((x) => x.kind === kind).length;
    L.push(`## ${title}: ${total.toLocaleString('en-US')}`);
    L.push('');
    L.push(`| Cause | ${states.join(' | ')} | All | Share |`);
    L.push(`|---|${states.map(() => '---:').join('|')}|---:|---:|`);
    for (const c of classes) {
      const n = all.filter((x) => x.kind === kind && x.cls === c).length;
      L.push(`| ${what[c]} | ${states.map((st) => per[st].misses_by_class[kind][c]).join(' | ')} | ${n} | ${total ? pyRound((100 * n) / total, 1) : 0}% |`);
    }
    L.push('');
    for (const c of classes) {
      const ex = pickExamples(all.filter((x) => x.kind === kind && x.cls === c));
      if (!ex.length) continue;
      L.push(`**${what[c]}**`);
      for (const x of ex) {
        const p = x.key.slice(0, -6), yq = x.key.slice(-5);
        L.push(`- ${p} (${x.st}), ${quarterLabel(yq)}: EPA ${x.hp} → **${x.h}** → ${x.hn}`);
      }
      L.push('');
    }
  };
  section('missed', MISS_CLASSES, 'EPA flagged, we did not', {
    we_flagged_prev_q: 'Our window met the rule the quarter before and had closed',
    epa_flagged_prev_q: "EPA's flag carried over from the quarter before",
    monthly_breach_below_rule: 'Monthly-average breach, but no 4-of-6 or far-over 2-of-6 window',
    other_limit_breach_only: 'Breaches only on daily-maximum or other non-monthly limits',
    no_breach_reported: 'No reported value over any limit that quarter',
  });
  section('false', FALSE_CLASSES, 'We flagged, EPA did not', {
    epa_flags_next_q: 'EPA flags the permit the next quarter',
    epa_flagged_prev_q: 'EPA flagged the quarter before and cleared this one',
    no_epa_flag_adjacent: 'No EPA flag the quarter before or after',
  });
  const k = pooled.permit_quarter;
  L.push(`Pooled: n ${k.n.toLocaleString('en-US')}, κ ${k.kappa}, precision ${k.precision}, recall ${k.recall}.`);
  L.push('');
  return L.join('\n');
}

/**
 * A few examples per class, spread across states: the first per state in key order, then more.
 * @template {{ st: string, key: string }} T
 * @param {T[]} xs
 * @returns {T[]}
 */
function pickExamples(xs) {
  /** @type {T[]} */
  const out = [];
  const seen = new Set();
  for (const x of xs) if (!seen.has(x.st) && out.length < EXAMPLES) { seen.add(x.st); out.push(x); }
  for (const x of xs) if (out.length < EXAMPLES && !out.includes(x)) out.push(x);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
