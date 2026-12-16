// The monthly ceiling, measured on real permits in all seven states: every time a monthly-average
// limit was one bad month from EPA's count, what did the next month do against the ceiling, and did
// the count behave as the ceiling said? (A month inside the ceiling must leave the count open; a
// month past it must complete it.)
//   node eval/ceiling-check.js [--states OH,PA,MO,MI,CA,IL,CO] [--out eval/results/ceiling.json]
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadRefs, readDmrs } from './read-echo.js';
import { buildSeries } from '../engine/permit.js';
import { monthsToFlag, NO_DATA } from '../engine/window.js';
import { quarterStart } from '../engine/calendar.js';
import { ceilingFor } from '../strip/ceiling.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FYS = ['2023', '2024', '2025', '2026'];

/** Tally one state's limits. Exported for tests. */
export function checkCeilings(permits, lo, hi) {
  const t = { warnings: 0, ceilings: 0, kindLimit: 0, kindFar: 0, nextReported: 0, heldInside: 0, wentPast: 0, insideAndOpen: 0, pastAndMet: 0, contradictions: 0 };
  for (const { limits, readings } of permits.values()) {
    const series = buildSeries(limits, readings);
    for (const l of limits) {
      if (!l.monthlyAvg) continue;
      const s = series.get(l.id);
      if (!s || !s.size) continue;
      const lastLimit = new Map();
      for (const r of readings) if (r.limitId === l.id) lastLimit.set(r.month, r.limit ?? l.limit);
      for (let m = lo + 5; m < hi; m++) {
        if (!s.has(m)) continue;
        const n = monthsToFlag(s, l.group, m);
        if (n !== 1) continue;
        t.warnings++;
        const c = ceilingFor(s, l.group, m, l.qualifier, lastLimit.get(m) ?? l.limit);
        if (c.kind !== 'limit' && c.kind !== 'far') continue;
        t.ceilings++;
        if (c.kind === 'limit') t.kindLimit++; else t.kindFar++;
        const next = s.get(m + 1);
        if (!next) continue;
        t.nextReported++;
        // inside the ceiling: within the limit (limit kind) or short of the far-over line (far kind)
        const inside = c.kind === 'limit' ? !next.over : !(next.over && next.pct >= (l.group === '1' ? 40 : 20));
        const met = monthsToFlag(s, l.group, m + 1) === 0;
        if (inside) { t.heldInside++; if (!met) t.insideAndOpen++; } else { t.wentPast++; if (met) t.pastAndMet++; }
        if ((inside && met) || (!inside && !met)) t.contradictions++;
      }
    }
  }
  return t;
}

async function main() {
  const { values } = parseArgs({ options: { states: { type: 'string', default: 'OH,PA,MO,MI,CA,IL,CO' }, out: { type: 'string', default: 'eval/results/ceiling.json' } } });
  const refs = await loadRefs(resolve(ROOT, 'eval/ref'));
  const lo = quarterStart(`${FYS[0]}1`);
  const hi = quarterStart(`${FYS[FYS.length - 1]}4`) + 2;
  const out = { fys: FYS, states: {} };
  for (const st of values.states.split(',')) {
    const files = FYS.map((fy) => resolve(ROOT, `data/raw/${st}/dmrs_fy${fy}_${st}.csv.gz`));
    const { permits } = await readDmrs({ files, refs, lo, hi, encoding: 'latin1' });
    out.states[st] = checkCeilings(permits, lo, hi);
    console.log(st, JSON.stringify(out.states[st]));
  }
  const all = Object.values(out.states).reduce((a, b) => { for (const k of Object.keys(b)) a[k] = (a[k] || 0) + b[k]; return a; }, {});
  out.all = all;
  out.heldOut = ['MO', 'MI', 'CA', 'IL', 'CO'].filter((s) => out.states[s]).map((s) => out.states[s]).reduce((a, b) => { for (const k of Object.keys(b)) a[k] = (a[k] || 0) + b[k]; return a; }, {});
  await writeFile(resolve(ROOT, values.out), JSON.stringify(out, null, 1));
  console.log('all', JSON.stringify(all));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
