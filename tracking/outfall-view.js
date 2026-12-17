// What the outfall panel and glance say about one outfall: its status, the closest limit (with
// its seasonal values), next month's ceiling, and EPA's latest code reconciled with Outfall's
// status. Pure; the resolver, the page and the mock all call it.
import { prepare, stripAt } from '../strip/strip-model.js';
import { ceilingFor } from '../strip/ceiling.js';
import { pollutantName, formatValue, epaCodeWords, quarterPlain, monthLabel, titleCase } from '../strip/words.js';
import { inSentence } from '../strip/words.js';
import { limitWord } from './value-words.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Calendar months (0-11) as ranges, wrapping the year: [10, 11, 0, 1] -> "Nov–Feb".
 * @param {number[]} months
 */
export function monthRanges(months) {
  const on = new Set(months);
  if (on.size === 12) return 'all year';
  const start = [...Array(12).keys()].find((m) => !on.has(m));
  const runs = [];
  let run = null;
  for (let k = 1; k <= 12; k++) {
    const m = (start + k) % 12;
    if (on.has(m)) {
      if (!run) run = [m, m]; else run[1] = m;
    } else if (run) { runs.push(run); run = null; }
  }
  if (run) runs.push(run);
  return runs.sort((x, y) => x[0] - y[0]).map(([a, b]) => (a === b ? MONTHS[a] : `${MONTHS[a]}–${MONTHS[b]}`)).join(', ');
}

/**
 * The limit in force, with the months it applies when the permit sets a different limit in
 * other months: "1 mg/L (Jun–Oct), up to 5.5 mg/L in other months".
 * @param {any} permit @param {string} limitId @param {number} current @param {string} unit @param {string} qualifier
 */
export function seasonalLimit(permit, limitId, current, unit, qualifier) {
  const idx = permit.limits.findIndex((l) => l.id === limitId);
  /** calendar month -> the limit in force that month, latest year wins */
  const byMonth = new Map();
  for (const v of [...permit.values].filter((x) => x[0] === idx && x[7] !== null && x[7] !== undefined).sort((a, b) => (a[1] < b[1] ? -1 : 1))) {
    byMonth.set(Number(v[1].slice(5, 7)) - 1, v[7]);
  }
  const base = `${formatValue(current)} ${unit}`;
  const others = [...byMonth.values()].filter((l) => l !== current);
  if (!others.length) return base;
  const when = [...byMonth.entries()].filter(([, l]) => l === current).map(([m]) => m);
  const loosest = limitWord(qualifier) === 'at least' ? Math.min(...others) : Math.max(...others);
  return `${base} (${monthRanges(when)}), ${limitWord(qualifier) === 'at least' ? 'down to' : 'up to'} ${formatValue(loosest)} ${unit} in other months`;
}

/**
 * EPA's latest quarterly code in plain words, with the sentence that reconciles it with
 * Outfall's own status when they seem to disagree.
 * @param {{ epaLastFlag?: string, epaQuarter?: string }} status
 * @param {number | null} monthsToFlag
 */
export function epaLine(status, monthsToFlag) {
  if (!status?.epaLastFlag) return null;
  const text = `${epaCodeWords(status.epaLastFlag)}${status.epaQuarter ? ` (${quarterPlain(status.epaQuarter)})` : ''}`;
  const flagged = status.epaLastFlag === 'E' || status.epaLastFlag === 'X';
  const note = flagged && monthsToFlag !== null && monthsToFlag > 0
    ? 'EPA keeps a flag on from an earlier quarter until the plant is back in compliance. Outfall’s status looks ahead: how many bad months until EPA’s six-month count would bring a new flag.'
    : '';
  return { text, note };
}

/**
 * Next month's ceiling for the closest monthly-average limit at this outfall, from the permit's
 * latest month. Null when the permit has nothing to say.
 * @param {any} permit @param {string} outfall
 */
export function outfallView(permit, outfall) {
  const model = prepare(permit);
  if (!model.last) return null;
  const row = stripAt(model, model.last).rows.find((r) => r.limit.outfall === outfall);
  if (!row) return null;
  const last = row.cells[row.cells.length - 1];
  const limit = last?.limitThen ?? row.limit.limit;
  const unit = last?.unit || row.limit.unit;
  const c = ceilingFor(model.series.get(row.limit.id), row.limit.group, model.last, row.limit.qualifier, limit);
  const name = pollutantName(row.limit.name);
  const next = monthLabel(c.next);
  const keep = c.direction === 'below' ? 'under' : 'above';
  let sentence = '';
  let target = '';
  if (c.kind === 'limit') {
    sentence = `For ${next} not to complete EPA’s count, keep the ${inSentence(name)} monthly average at outfall ${outfall} ${c.direction === 'below' ? 'at or below' : 'at or above'} ${formatValue(c.bound)} ${unit}.`;
    target = `keep ${name.toLowerCase()} ${c.direction === 'below' ? 'at or below' : 'at or above'} ${formatValue(c.bound)} ${unit}`;
  } else if (c.kind === 'far') {
    sentence = `For ${next} not to complete EPA’s count, keep the ${inSentence(name)} monthly average at outfall ${outfall} ${keep} ${formatValue(c.bound)} ${unit}. `
      + `One more month that far past the ${formatValue(limit)} ${unit} limit brings EPA’s flag.`;
    // the far-over line sits above the permit limit: say so, so it never reads as permission to exceed the limit
    target = `keep ${name.toLowerCase()} ${keep} ${formatValue(c.bound)} ${unit} (the limit is ${formatValue(limit)} ${unit})`;
  } else if (c.kind === 'already') {
    sentence = `EPA’s flag is due on ${name} at outfall ${outfall} whatever ${next} shows.`;
  } else {
    sentence = `No single result in ${next} can bring EPA’s flag at outfall ${outfall}.`;
  }
  return {
    name, monthsToFlag: row.monthsToFlag, limit, unit, qualifier: row.limit.qualifier, kind: c.kind, next, sentence, target,
    limitText: `${name}, monthly average ${limitWord(row.limit.qualifier)} ${seasonalLimit(permit, row.limit.id, limit, unit, row.limit.qualifier)}`,
    row,
  };
}

/**
 * The outfall panel's words, without the six-month cells (the page draws those from the permit).
 * @param {any} permit @param {string} outfall @param {any} status
 */
export function outfallSummary(permit, outfall, status) {
  if (!permit) return { view: null, epa: null, permitName: '' };
  const v = outfallView(permit, outfall);
  const months = typeof status?.monthsToFlag === 'number' ? status.monthsToFlag : v ? v.monthsToFlag : null;
  return {
    permitName: titleCase(permit.name),
    view: v ? { name: v.name, monthsToFlag: v.monthsToFlag, limitText: v.limitText, sentence: v.sentence, target: v.target, kind: v.kind, next: v.next } : null,
    epa: epaLine(status, months),
  };
}
