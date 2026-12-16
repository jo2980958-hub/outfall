// Parity: the JavaScript engine against the frozen Python oracle on every permit-month and
// permit-quarter of a state. Run data-pipeline/oracle-dump.py first (it writes
// eval/cache/oracle_<ST>.tsv.gz and oracle_<ST>.json), then:
//   node eval/parity.js --state OH [--state PA]
// Writes eval/cache/js_<ST>.tsv.gz and merges counts into eval/results/parity.json.

import { createReadStream } from 'node:fs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createGunzip, gzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { evaluateState } from './run-eval.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = resolve(ROOT, 'eval/cache');
const DEV_QNCR = /** @type {Record<string, string>} */ ({
  OH: resolve(ROOT, '../research/epa/OH/qncr_history_OH.csv.gz'),
  PA: resolve(ROOT, '../research/epa/holdout_PA/qncr_history_PA.csv.gz'),
});

/**
 * The JS side's dump lines, in the oracle's line format.
 * @param {Map<string, import('./engine-pass.js').PermitReading>} readings
 */
export function dumpLines(readings) {
  /** @type {string[]} */
  const lines = [];
  for (const [p, r] of readings) {
    if (r.hasMonthlyAvg) lines.push(`P\t${p}`);
    if (r.hasMonthlyAvg) for (const [m, v] of r.timeline) lines.push(`M\t${p}\t${m}\t${v}`);
    for (const q of new Set([...r.reported, ...r.flagged])) lines.push(`Q\t${p}\t${q}\t${r.flagged.has(q) ? 1 : 0}`);
  }
  return lines;
}

/** @param {string} file */
async function readLines(file) {
  const out = [];
  const rl = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const l of rl) if (l) out.push(l);
  return out;
}

/**
 * Deep compare two JSON values; numbers compare by value (Python prints 2.0 where JS prints 2).
 * @param {any} a @param {any} b @param {string} path @param {string[]} diffs
 */
function deepDiff(a, b, path, diffs) {
  if (a !== null && typeof a === 'object') {
    if (b === null || typeof b !== 'object') { diffs.push(path); return; }
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) deepDiff(a[k], b[k], `${path}.${k}`, diffs);
  } else if (a !== b) diffs.push(path);
}

/** @param {string} state */
async function parity(state) {
  const fys = ['2023', '2024', '2025', '2026'];
  const { out, readings } = await evaluateState({
    state, fys, raw: resolve(ROOT, 'data/raw'), qncrFile: DEV_QNCR[state] ?? resolve(ROOT, 'data/raw', state, `qncr_${state}.csv.gz`), ref: resolve(ROOT, 'eval/ref'),
  });
  const js = dumpLines(readings);
  await writeFile(resolve(CACHE, `js_${state}.tsv.gz`), gzipSync(`${js.join('\n')}\n`));
  const py = await readLines(resolve(CACHE, `oracle_${state}.tsv.gz`));
  const pySet = new Set(py);
  const jsSet = new Set(js);
  const onlyPy = py.filter((l) => !jsSet.has(l));
  const onlyJs = js.filter((l) => !pySet.has(l));
  /** @param {string[]} ls @param {string} t */
  const count = (ls, t) => ls.filter((l) => l[0] === t).length;
  const oracleSummary = JSON.parse(await readFile(resolve(CACHE, `oracle_${state}.json`), 'utf8'));
  /** @type {string[]} */
  const summaryDiffs = [];
  deepDiff(oracleSummary, Object.fromEntries(Object.keys(oracleSummary).map((k) => [k, out[k]])), state, summaryDiffs);
  return {
    dmr_rows: out.dmr_rows,
    permits: { oracle: count(py, 'P'), js: count(js, 'P') },
    permit_months: { oracle: count(py, 'M'), js: count(js, 'M') },
    permit_quarters: { oracle: count(py, 'Q'), js: count(js, 'Q') },
    flagged_permit_quarters: { oracle: py.filter((l) => l[0] === 'Q' && l.endsWith('\t1')).length, js: js.filter((l) => l[0] === 'Q' && l.endsWith('\t1')).length },
    lines_only_in_oracle: onlyPy.length,
    lines_only_in_js: onlyJs.length,
    examples: [...onlyPy.slice(0, 5).map((l) => `oracle ${l}`), ...onlyJs.slice(0, 5).map((l) => `js ${l}`)],
    summary_fields_compared: Object.keys(oracleSummary).length,
    summary_differences: summaryDiffs,
    identical: onlyPy.length === 0 && onlyJs.length === 0 && summaryDiffs.length === 0,
  };
}

async function main() {
  const { values } = parseArgs({ options: { state: { type: 'string', multiple: true, default: ['OH', 'PA'] } } });
  await mkdir(resolve(ROOT, 'eval/results'), { recursive: true });
  const file = resolve(ROOT, 'eval/results/parity.json');
  /** @type {Record<string, any>} */
  let all = {};
  try { all = JSON.parse(await readFile(file, 'utf8')); } catch { all = {}; }
  for (const st of values.state) {
    const r = await parity(st.toUpperCase());
    all[st.toUpperCase()] = { checked: new Date().toISOString().slice(0, 10), fys: '2023-2026', ...r };
    console.log(st, JSON.stringify(r, null, 1));
  }
  await writeFile(file, `${JSON.stringify(all, null, 1)}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
