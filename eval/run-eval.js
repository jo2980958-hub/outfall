// npm run eval -- --state OH [--only lead|agreement] [--fys 2023,2024,2025,2026]
//                 [--raw data/raw] [--qncr <file>] [--ref eval/ref] [--out eval/results]
// Reads the state's DMR slices, runs the engine over every permit, scores against EPA's
// quarterly flags and writes eval/results/<ST>.json.

import { mkdir, writeFile, access } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadRefs, readDmrs, readQncr } from './read-echo.js';
import { readPermits } from './engine-pass.js';
import { agreement } from './agreement.js';
import { leadBlock } from './lead-time.js';
import { quarterStart } from '../engine/calendar.js';
import { pyRound } from './py-compat.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** QNCR files the dev-state spike used; held-out states use the slice next to their DMRs. */
const DEV_QNCR = {
  OH: resolve(ROOT, '../research/epa/OH/qncr_history_OH.csv.gz'),
  PA: resolve(ROOT, '../research/epa/holdout_PA/qncr_history_PA.csv.gz'),
};

/** @param {string} f */
async function exists(f) {
  try { await access(f); return true; } catch { return false; }
}

/**
 * Everything the eval computes for one state, in the oracle's layout plus the E90 check.
 * @param {object} a
 * @param {string} a.state
 * @param {string[]} a.fys
 * @param {string} a.raw
 * @param {string} a.qncrFile
 * @param {string} a.ref
 * @param {'lead' | 'agreement' | undefined} [a.only]
 */
export async function evaluateState({ state, fys, raw, qncrFile, ref, only }) {
  const refs = await loadRefs(ref);
  const lo = quarterStart(`${fys[0]}1`);
  const hi = quarterStart(`${fys[fys.length - 1]}4`) + 2;
  const files = fys.map((fy) => `${raw}/${state}/dmrs_fy${fy}_${state}.csv.gz`);
  const { rows, permits, e90 } = await readDmrs({ files, refs, lo, hi });
  const qncr = await readQncr(qncrFile);
  const readings = readPermits(permits, lo, hi);
  /** @type {Record<string, any>} */
  const out = { state, fys, dmr_rows: rows };
  /** @type {ReturnType<typeof agreement> | null} */
  let agr = null;
  if (only !== 'lead') {
    agr = agreement({ readings, qncr, fys, lo });
    Object.assign(out, agr.out);
    const tp = e90.tp, fp = e90.fp, fn = e90.fn + e90.e90WithoutValue;
    out.single_value_vs_e90 = {
      ...e90,
      precision: pyRound(tp / Math.max(1, tp + fp), 3),
      recall: pyRound(tp / Math.max(1, tp + fn), 3),
    };
  }
  if (only !== 'agreement') Object.assign(out, leadBlock({ readings, qncr, fys, lo, hi }));
  return { out, readings, qncr, agr, lo, hi };
}

/** @param {Record<string, any>} o */
function summary(o) {
  const lines = [`${o.state} FY${o.fys[0]}-FY${o.fys[o.fys.length - 1]}: ${o.dmr_rows.toLocaleString('en-US')} DMR rows`];
  const k = o.pq_lookback6;
  if (k) {
    lines.push(`  permit-quarters (>= 6 months prior data): n ${k.n}  kappa ${k.kappa}  precision ${k.precision}  recall ${k.recall}  agree ${k.agree} vs never-flagged ${k.never_flagged}`);
    lines.push(`  kappa by FY: ${o.fys.map((/** @type {string} */ fy) => o[`pq_fy${fy}`].kappa).join(' / ')}`);
    lines.push(`  misses by previous quarter: ${JSON.stringify(o.fn_causes_lookback6)}`);
    const e = o.single_value_vs_e90;
    lines.push(`  single value vs E90: precision ${e.precision} recall ${e.recall}`);
  }
  const l = o.lead_all_complete_quarters;
  if (l) {
    lines.push(`  lead (${l.quarters.length} quarters): ${l.new_flags} new flags of ${l.tracked} tracked (base ${l.base_rate}); warned ${pyRound(l.share_warned * 100, 1)}%; median lead ${l.median_lead} (mean ${l.mean_lead})`);
    lines.push(`  lead distribution ${JSON.stringify(l.lead_dist)}; warning precision ${l.warning_precision} (${pyRound(l.warning_precision / l.base_rate, 1)}x base); false ${l.false_per_100} per 100`);
  }
  return lines.join('\n');
}

async function main() {
  const { values } = parseArgs({
    options: {
      state: { type: 'string' },
      only: { type: 'string' },
      fys: { type: 'string', default: '2023,2024,2025,2026' },
      raw: { type: 'string', default: resolve(ROOT, 'data/raw') },
      qncr: { type: 'string' },
      ref: { type: 'string', default: resolve(ROOT, 'eval/ref') },
      out: { type: 'string', default: resolve(ROOT, 'eval/results') },
    },
  });
  const state = (values.state ?? '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(state)) throw new Error('usage: npm run eval -- --state OH [--only lead|agreement]');
  if (values.only && values.only !== 'lead' && values.only !== 'agreement') throw new Error('--only takes lead or agreement');
  const fys = values.fys.split(',');
  const own = resolve(values.raw, state, `qncr_${state}.csv.gz`);
  const qncrFile = values.qncr ?? (/** @type {Record<string, string>} */ (DEV_QNCR)[state] && !(await exists(own)) ? /** @type {Record<string, string>} */ (DEV_QNCR)[state] : own);
  const t0 = Date.now();
  const { out } = await evaluateState({ state, fys, raw: values.raw, qncrFile, ref: values.ref, only: /** @type {any} */ (values.only) });
  out.seconds = Math.round((Date.now() - t0) / 1000);
  await mkdir(values.out, { recursive: true });
  const name = values.only ? `${state}.${values.only}.json` : `${state}.json`;
  await writeFile(resolve(values.out, name), `${JSON.stringify(out, null, 1)}\n`);
  console.log(summary(out));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
