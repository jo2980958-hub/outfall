// Report rows arrive from the browser; check them before anything is written. Pure.
import { monthIndex, monthLabel } from '../engine/calendar.js';

export const MAX_ROWS = 2000;

/**
 * @param {unknown} rows
 * @param {any} permit bundle-shaped permit
 * @returns {{ ok: true, rows: any[] } | { ok: false, error: string }}
 */
export function validateRows(rows, permit) {
  if (!Array.isArray(rows) || rows.length === 0) return { ok: false, error: 'The report has no values.' };
  if (rows.length > MAX_ROWS) return { ok: false, error: `A month's report has at most ${MAX_ROWS} values; this one has ${rows.length}.` };
  const ids = new Set(permit.limits.map((l) => l.id));
  const months = new Set();
  const clean = [];
  for (const [i, r] of rows.entries()) {
    const at = `Value ${i + 1}`;
    if (!r || typeof r !== 'object') return { ok: false, error: `${at} is not a value.` };
    if (!ids.has(r.limitId)) return { ok: false, error: `${at} is for a limit ${permit.npdes} does not have (${String(r.limitId).slice(0, 80)}).` };
    if (typeof r.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(r.month)) return { ok: false, error: `${at} has no month in the form YYYY-MM.` };
    const value = r.value === null || r.value === undefined || r.value === '' ? null : Number(r.value);
    if (value !== null && !Number.isFinite(value)) return { ok: false, error: `${at} is not a number.` };
    const nodi = r.nodi === undefined || r.nodi === null ? '' : String(r.nodi);
    if (!/^[A-Z0-9]{0,4}$/i.test(nodi)) return { ok: false, error: `${at} has a no-data code EPA does not use (${nodi.slice(0, 10)}).` };
    if (value === null && !nodi) continue;
    const row = { limitId: r.limitId, month: r.month, value, nodi: nodi.toUpperCase() };
    if (r.limit !== undefined && r.limit !== null) {
      if (!Number.isFinite(Number(r.limit))) return { ok: false, error: `${at} has a limit that is not a number.` };
      row.limit = Number(r.limit);
    }
    if (r.qualifier) {
      if (!['<=', '=', '<', '>=', '>'].includes(r.qualifier)) return { ok: false, error: `${at} has an unknown limit qualifier.` };
      row.qualifier = r.qualifier;
    }
    if (r.unit) row.unit = String(r.unit).slice(0, 40);
    months.add(r.month);
    clean.push(row);
  }
  if (!clean.length) return { ok: false, error: 'The report has no values.' };
  if (months.size > 1) return { ok: false, error: `One month per report; this one has ${[...months].sort().join(', ')}.` };
  // EPA's own values are never overwritten by an upload: a month EPA already holds is refused
  const [month] = months;
  if ((permit.values || []).some((v) => v[1] === month && v[10] !== 'import')) {
    return { ok: false, error: `EPA's records already hold ${monthLabel(monthIndex(month))} for ${permit.npdes}. Outfall keeps EPA's values as they are, so upload a month EPA doesn't have yet.` };
  }
  // a report is for a month that has ended: a future month would set the status in a window with no data
  const now = new Date();
  const thisMonth = monthIndex(`${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`);
  if (monthIndex(month) > thisMonth) {
    return { ok: false, error: `${monthLabel(monthIndex(month))} hasn't happened yet. Add a report once its month has ended.` };
  }
  return { ok: true, rows: clean };
}
