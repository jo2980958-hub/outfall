// What a month's report changes, before anything is written: values over their limits, the
// effect on months to EPA flag, and the investigations and 24-hour reports to open. Pure.
import { isOver, overPercent, farOverLine, isQualifier } from '../engine/limits.js';
import { monthIndex } from '../engine/calendar.js';
import { buildSeries, permitStatus } from '../engine/permit.js';
import { engineInputs } from '../permits/from-bundle.js';

/** Is this limit a maximum (daily, weekly or instantaneous)? @param {any} l */
export function isMaximum(l) {
  return !l.monthlyAvg && /(DAILY|INST)\s*(MX|MAX)/i.test(String(l.statDesc || ''));
}

/**
 * Pure part: what a report changes. Exported for tests.
 * @param {any} permit bundle-shaped permit before the report
 * @param {ReportRow[]} rows
 * @param {string[]} list24h parameter codes listed for 24-hour reporting
 */
export function assessReport(permit, rows, list24h) {
  const byId = new Map(permit.limits.map((l) => [l.id, l]));
  const month = rows.reduce((m, r) => (r.month > m ? r.month : m), '');
  const before = engineView(permit, monthIndex(month) - 1);
  const after = engineView(withRows(permit, rows), monthIndex(month));
  const over = [];
  for (const r of rows) {
    const l = byId.get(r.limitId);
    if (!l || r.value === null || r.value === undefined || r.nodi) continue;
    const q = r.qualifier || l.qualifier;
    const L = r.limit ?? l.limit;
    if (!isQualifier(q) || !isOver(q, L, r.value)) continue;
    const pct = overPercent(q, L, r.value);
    const line = farOverLine(l.group);
    const b = before.byLimit.get(l.id);
    const a = after.byLimit.get(l.id);
    over.push({
      limit: l, value: r.value, limitValue: L, unit: r.unit || l.unit, pct, far: line !== null && pct >= line && l.monthlyAvg,
      monthsBefore: b ?? null, monthsAfter: a ?? null, flagNext: l.monthlyAvg && a === 0 && (b ?? 99) > 0,
      needs24h: isMaximum(l) && list24h.includes(l.parameter),
    });
  }
  over.sort((x, y) => Number(y.flagNext) - Number(x.flagNext) || Number(y.needs24h) - Number(x.needs24h) || y.pct - x.pct);
  return { month, before: before.min, after: after.min, over, groups: groupOver(over) };
}

/**
 * One investigation per pollutant per outfall: a month's ammonia breach usually shows on the
 * concentration and the load limit, monthly and weekly, and has one cause.
 * @param {any[]} over
 */
export function groupOver(over) {
  const groups = new Map();
  for (const o of over) {
    const k = `${o.limit.outfall}|${o.limit.parameter}`;
    if (!groups.has(k)) groups.set(k, { outfall: o.limit.outfall, parameter: o.limit.parameter, name: o.limit.name, values: [] });
    groups.get(k).values.push(o);
  }
  return [...groups.values()].map((g) => ({
    ...g,
    flagNext: g.values.some((v) => v.flagNext),
    needs24h: g.values.find((v) => v.needs24h) || null,
    monthly: g.values.find((v) => v.limit.monthlyAvg) || null,
  }));
}

/**
 * Several values for one limit in one month keep the worst, as EPA's comparison does. With
 * byUnit, one is kept per unit instead, so a concentration and its load both stay.
 */
export function worstPerMonth(rows, permit, byUnit = false) {
  const byId = new Map(permit.limits.map((l) => [l.id, l]));
  const keep = new Map();
  const score = (r) => {
    const l = byId.get(r.limitId);
    if (!l || r.value === null || r.value === undefined || r.nodi) return [-1, -Infinity];
    const q = r.qualifier || l.qualifier;
    const L = r.limit ?? l.limit;
    if (!isQualifier(q)) return [-1, -Infinity];
    return [isOver(q, L, r.value) ? 1 : 0, overPercent(q, L, r.value)];
  };
  for (const r of rows) {
    const k = `${r.limitId}|${r.month}${byUnit ? `|${r.unit || byId.get(r.limitId)?.unit || ''}` : ''}`;
    const prev = keep.get(k);
    if (!prev) { keep.set(k, r); continue; }
    const a = score(r);
    const b = score(prev);
    if (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])) keep.set(k, r);
  }
  return [...keep.values()];
}

function withRows(permit, rows) {
  const idx = new Map(permit.limits.map((l, i) => [l.id, i]));
  const extra = rows.filter((r) => idx.has(r.limitId)).map((r) => [idx.get(r.limitId), r.month, r.value, r.nodi || '', '', '', '', r.limit ?? null, r.qualifier ?? '']);
  return { ...permit, values: [...permit.values, ...extra] };
}

function engineView(permit, m) {
  const { limits, readings } = engineInputs(permit);
  const st = permitStatus(limits, buildSeries(limits, readings), m);
  return { min: st.monthsToFlag, byLimit: new Map(st.limits.map((x) => [x.id, x.monthsToFlag])) };
}

