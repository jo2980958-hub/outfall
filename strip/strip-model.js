// Everything the Six-Month Strip draws, computed from one permit with the shared engine.
// Runs in the browser and in tests; no Forge imports.
import { buildSeries, permitStatus, flaggedQuarters } from '../engine/permit.js';
import { windowCells, monthsToFlag, WINDOW, NO_DATA } from '../engine/window.js';
import { farOverLine, isOver, overPercent, isQualifier } from '../engine/limits.js';
import { monthIndex, fiscalQuarter, quarterStart } from '../engine/calendar.js';
import { engineInputs } from '../permits/from-bundle.js';

export const EPA_FLAG = new Set(['E', 'X']);

/**
 * @param {any} permit bundle-shaped permit
 */
export function prepare(permit) {
  const { limits, readings } = engineInputs(permit);
  const series = buildSeries(limits, readings);
  /** raw values by limit id and month, for the numbers printed in each cell */
  const raw = new Map();
  for (const v of permit.values) {
    const id = limits[v[0]].id;
    if (!raw.has(id)) raw.set(id, new Map());
    raw.get(id).set(monthIndex(v[1]), { value: v[2], nodi: v[3], epaMark: v[4], limit: v[7] ?? limits[v[0]].limit, qualifier: v[8] || limits[v[0]].qualifier, unit: v[9] || limits[v[0]].unit, source: v[10] || 'snapshot' });
  }
  // an added month carries a concentration and a load: print the one in the unit the limit's other
  // months use, when it tells the same story (over, far over) as the value the count reads
  const usual = usualUnits(permit);
  for (const v of permit.reported || []) {
    const l = limits[v[0]];
    const cur = raw.get(l.id)?.get(monthIndex(v[1]));
    const unit = v[9] || l.unit;
    if (!cur || cur.unit === usual.get(v[0]) || unit !== usual.get(v[0])) continue;
    const state = (value, nodi, L, q) => {
      if (value === null || value === undefined || nodi || !isQualifier(q)) return 'none';
      if (!isOver(q, L, value)) return 'within';
      const line = farOverLine(l.group);
      return line !== null && overPercent(q, L, value) >= line ? 'far' : 'over';
    };
    const L = v[7] ?? l.limit;
    if (state(v[2], v[3], L, v[8] || l.qualifier) !== state(cur.value, cur.nodi, cur.limit, cur.qualifier)) continue;
    raw.get(l.id).set(monthIndex(v[1]), { ...cur, value: v[2], nodi: v[3], limit: L, qualifier: v[8] || l.qualifier, unit });
  }
  const months = readings.map((r) => r.month);
  const first = months.length ? Math.min(...months) : 0;
  const last = months.length ? Math.max(...months) : 0;
  const epa = new Map((permit.quarters || []).map((q) => [q[0], String(q[1] || '').trim()]));
  const ours = flaggedQuarters(limits, series);
  const monthly = limits.filter((l) => l.monthlyAvg);
  /** months to flag at the end of every month */
  const timeline = [];
  for (let m = first; m <= last; m++) {
    const st = permitStatus(limits, series, m);
    timeline.push({ month: m, monthsToFlag: st.limits.length ? st.monthsToFlag : NO_DATA });
  }
  const quarters = [];
  for (let q = quarterStart(fiscalQuarter(first)); q <= last; q += 3) {
    const yq = fiscalQuarter(q);
    quarters.push({ yq, start: q, epa: epa.get(yq) || '', epaFlag: EPA_FLAG.has(epa.get(yq) || ''), ours: ours.has(yq) });
  }
  return { permit, limits, monthly, series, raw, first, last, timeline, quarters, epa };
}

/** The unit each limit's values are most often in (ties go to the permit's own unit). @param {any} permit */
export function usualUnits(permit) {
  const out = new Map();
  permit.limits.forEach((l, i) => {
    const n = new Map();
    for (const v of permit.values) if (v[0] === i && v[2] !== null) n.set(v[9] || l.unit, (n.get(v[9] || l.unit) || 0) + 1);
    let best = l.unit;
    for (const [u, c] of n) if (c > (n.get(best) || 0)) best = u;
    out.set(i, best);
  });
  return out;
}

/**
 * The strip at the end of `month`: one row per monthly-average limit with data near it.
 * @param {ReturnType<typeof prepare>} model
 * @param {number} month
 */
export function stripAt(model, month) {
  const rows = [];
  for (const l of model.monthly) {
    const s = model.series.get(l.id);
    const cells = windowCells(s, l.group, month);
    if (!cells.some((c) => c.reported)) continue;
    const rawById = model.raw.get(l.id) || new Map();
    rows.push({
      limit: l,
      farLine: farOverLine(l.group),
      monthsToFlag: monthsToFlag(s, l.group, month),
      cells: cells.map((c) => {
        const r = rawById.get(c.month);
        return { ...c, value: r ? r.value : null, limitThen: r ? r.limit : l.limit, unit: r ? r.unit : l.unit, nodi: r ? r.nodi : '', epaOver: Boolean(r && r.epaMark === 'E90'), source: r ? r.source : null };
      }),
    });
  }
  rows.sort((a, b) => a.monthsToFlag - b.monthsToFlag || b.cells.filter((c) => c.over).length - a.cells.filter((c) => c.over).length || a.limit.name.localeCompare(b.limit.name));
  const permitMtf = rows.length ? rows[0].monthsToFlag : NO_DATA;
  const winQuarters = model.quarters.filter((q) => q.start + 2 >= month - WINDOW + 1 && q.start <= month);
  return { month, rows, monthsToFlag: permitMtf, driver: rows[0] || null, quarters: winQuarters };
}

/**
 * The next quarter EPA flagged after `month` (for "EPA flagged this plant in ..." lines).
 * @param {ReturnType<typeof prepare>} model
 * @param {number} month
 */
export function nextEpaFlag(model, month) {
  return model.quarters.find((q) => q.start > month && q.epaFlag) || null;
}

/**
 * Months, counted back from the start of a quarter, that the permit had been at one month or
 * less from the flag (the lead the scoring tab measures).
 * @param {ReturnType<typeof prepare>} model
 * @param {string} yq
 */
export function leadBefore(model, yq) {
  const start = quarterStart(yq);
  const byMonth = new Map(model.timeline.map((t) => [t.month, t.monthsToFlag]));
  let lead = 0;
  for (let m = start - 1; m >= start - WINDOW; m--) {
    if ((byMonth.get(m) ?? NO_DATA) <= 1) lead++;
    else break;
  }
  return lead;
}

/**
 * The first month of the unbroken run, ending just before a quarter, in which the permit stood at
 * one bad month or less from EPA's count (the early warning before that quarter's flag), or null.
 * @param {ReturnType<typeof prepare>} model
 * @param {string} yq
 */
export function warnedSince(model, yq) {
  const start = quarterStart(yq);
  const byMonth = new Map(model.timeline.map((t) => [t.month, t.monthsToFlag]));
  let first = null;
  for (let m = start - 1; m >= start - 36; m--) {
    if ((byMonth.get(m) ?? NO_DATA) <= 1) first = m;
    else break;
  }
  return first;
}
