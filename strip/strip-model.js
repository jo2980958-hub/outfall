// Everything the Six-Month Strip draws, computed from one permit with the shared engine.
// Runs in the browser and in tests; no Forge imports.
import { buildSeries, permitStatus, flaggedQuarters } from '../engine/permit.js';
import { windowCells, monthsToFlag, WINDOW, NO_DATA } from '../engine/window.js';
import { farOverLine } from '../engine/limits.js';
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
    raw.get(id).set(monthIndex(v[1]), { value: v[2], nodi: v[3], epaMark: v[4], limit: v[7] ?? limits[v[0]].limit, unit: v[9] || limits[v[0]].unit, source: v[10] || 'snapshot' });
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
