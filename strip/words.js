// Plain words for the strip. EPA's terms (SNC, TRC, DMR) stay in tooltips and the rule book.
import { monthLabel, quarterLabel } from '../engine/calendar.js';
import { NO_DATA } from '../engine/window.js';

const SMALL = new Set(['of', 'and', 'the', 'for', 'at', 'in', 'on', 'to', 'a', 'an', 'de']);
const KEEP = new Set(['WWTP', 'STP', 'POTW', 'LLC', 'INC', 'II', 'III', 'SD', 'WRF', 'WPCP', 'MHP', 'USA', 'US', 'PA', 'OH', 'AK', 'LP', 'WTP', 'MUA', 'JT', 'TWP', 'WPCF', 'WPCP', 'WWTF', 'WRRF', 'WRP', 'STP', 'SWTP', 'AMD', 'DPW']);

/** "CITY OF LANCASTER" -> "City of Lancaster"; keeps acronyms. @param {string} s */
const EXPAND = { JT: 'Joint', TWP: 'Township', Univ: 'University', Auth: 'Authority', Jt: 'Joint', Twp: 'Township', Muni: 'Municipal', Mun: 'Municipal', Assn: 'Association', Wks: 'Works', Dept: 'Department', Co: 'Co.', Inc: 'Inc.', INC: 'Inc.', Corp: 'Corp.', Firstenergy: 'FirstEnergy' };
/** Spell out EPA's register abbreviations for display: "Univ Area Joint Auth" -> "University Area Joint Authority". */
function expand(s) {
  return s.split(/(\s+)/).map((w) => EXPAND[w] || w).join('');
}

export function titleCase(s) {
  if (!s) return '';
  if (s !== s.toUpperCase()) return expand(s);
  return s.split(/(\s+|-|\/)/).map((w, i) => {
    if (KEEP.has(w)) return w;
    const lw = w.toLowerCase();
    if (i > 0 && SMALL.has(lw)) return lw;
    return lw.charAt(0).toUpperCase() + lw.slice(1);
  }).join('').split(/(\s+)/).map((w) => EXPAND[w] || w).join('');
}

/** Parameter names from ECHO read "Nitrogen, ammonia total [as N]"; shorten for row titles. @param {string} s */
export function pollutantName(s) {
  const t = String(s || '').replace(/\s*\[.*?\]\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const known = [
    [/^nitrogen, ammonia total/i, 'Ammonia'],
    [/^solids, total suspended/i, 'Total suspended solids'],
    [/^solids, total dissolved/i, 'Total dissolved solids'],
    [/^chlorine, total residual/i, 'Chlorine (residual)'],
    [/^BOD, carbonaceous/i, 'Carbonaceous BOD (5-day)'],
    [/^BOD, 5-day/i, 'BOD (5-day)'],
    [/^phosphorus, total/i, 'Phosphorus'],
    [/^E\. coli/i, 'E. coli'],
    [/^coliform, fecal/i, 'Fecal coliform'],
    [/^oil & grease/i, 'Oil and grease'],
    [/^mercury, total low level/i, 'Mercury (low level)'],
    [/^oil and grease/i, 'Oil and grease'],
    [/^ph\b/i, 'pH'],
    [/^mercury, tot in bot/i, 'Mercury in bottom deposits'],
    [/^oxygen, dissolved/i, 'Dissolved oxygen'],
    [/^nitrogen, kjeldahl/i, 'Kjeldahl nitrogen'],
    [/^nitrogen, total/i, 'Total nitrogen'],
    [/^flow, in conduit/i, 'Flow'],
    [/^chlorine, total residual/i, 'Chlorine (residual)'],
    [/^solids, settleable/i, 'Settleable solids'],
    [/^di\[?2-ethylhexyl\]? phthalate/i, 'DEHP (a phthalate)'],
  ];
  for (const [re, name] of known) if (re.test(t)) return name;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** A pollutant name inside a sentence: "Ammonia" -> "ammonia", but "E. coli" and "BOD" stay. @param {string} name */
export function inSentence(name) {
  if (/^[A-Z][a-z]/.test(name) && !/^E\. coli/.test(name)) return name.charAt(0).toLowerCase() + name.slice(1);
  return name;
}

/** @param {number | null} v */
export function formatValue(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a === 0) return '0';
  if (a >= 1000) return Math.round(v).toLocaleString('en-US');
  if (a >= 100) return v.toFixed(0);
  if (a >= 10) return v.toFixed(1).replace(/\.0$/, '');
  if (a >= 1) return v.toFixed(2).replace(/0$/, '').replace(/\.0$/, '');
  return Number(v.toPrecision(2)).toString();
}

/** @param {number} n months to flag */
export function monthsPhrase(n) {
  if (n === NO_DATA) return 'No recent reports';
  if (n === 0) return 'At EPA’s count';
  return n === 1 ? '1 bad month away' : `${n} bad months away`;
}

/**
 * The sentence at the top of the strip.
 * @param {{ monthsToFlag: number, driver: any, month: number }} s
 */
export function stripSentence(s) {
  const what = s.driver ? inSentence(pollutantName(s.driver.limit.name)) : '';
  const outfall = s.driver ? `outfall ${s.driver.limit.outfall}` : '';
  if (s.monthsToFlag === NO_DATA) return { tone: 'quiet', text: `No monthly reports in the six months to ${monthLabel(s.month)}.` };
  if (s.monthsToFlag === 0) {
    const over = s.driver.cells.filter((c) => c.over).length;
    const far = s.driver.cells.filter((c) => c.far).length;
    const why = far >= 2 ? `${far} months far over the limit` : `${over} of the last 6 months over the limit`;
    return { tone: 'far', text: `EPA's six-month count is met: ${what} at ${outfall} has been ${why}.` };
  }
  if (s.monthsToFlag === 1) return { tone: 'limit', text: `One more month ${nextBadMonth(s.driver)} on ${what} at ${outfall} completes EPA's six-month count.` };
  return { tone: 'within', text: `No limit is close. It would take ${s.monthsToFlag} bad months in a row to complete EPA's six-month count.` };
}

/**
 * Which kind of bad month would complete the count for a row one month away: another month over
 * the limit (the four-in-six rule) or another month far over it (the two-in-six rule).
 * @param {{ cells: { over: boolean, far: boolean }[] }} row
 */
export function nextBadMonth(row) {
  const kept = row.cells.slice(1);
  return kept.filter((c) => c.over).length >= 3 ? 'over the limit' : 'far over the limit';
}

/** No-data codes EPA uses most, in words. @param {string} code */
export function nodiWords(code) {
  const words = { B: 'not detected', C: 'no discharge', 9: 'not required', N: 'no discharge', E: 'analysis not done', Q: 'not quantifiable', GG: 'sampled, not reported' };
  return words[code] || `code ${code}`;
}

/** Short form that fits under a cell. @param {string} code */
export function nodiShort(code) {
  return { B: 'n.d.', C: 'no flow', N: 'no flow', 9: 'n/r' }[code] || code;
}

/** EPA's quarterly code in plain English. @param {string} code */
export function epaCodeWords(code) {
  const c = String(code || '').trim();
  if (c === 'E' || c === 'X') return 'EPA flagged it';
  if (c === 'N' || c === 'V') return 'EPA noted a violation, no flag';
  if (c === 'D') return 'EPA: monthly report late';
  if (c === 'S' || c === 'T') return 'EPA: compliance schedule issue';
  if (c === 'R' || c === 'P' || c === 'Q') return 'EPA: earlier problem resolved';
  if (c === 'C') return 'EPA: in compliance';
  if (c === 'U') return 'EPA: not assessed';
  return 'No EPA code yet';
}

/** "FY2026 Q4 (Jul–Sep 2026)" -> "Jul–Sep 2026". @param {string} yq */
export function quarterPlain(yq) {
  const m = quarterLabel(yq).match(/\((.*)\)/);
  return m ? m[1] : quarterLabel(yq);
}

/** Status of a permit for list rows. @param {number} n */
export function statusLozenge(n) {
  if (n === 0) return { tone: 'danger', text: 'At EPA’s count' };
  if (n === 1) return { tone: 'warning', text: '1 bad month away' };
  if (n === NO_DATA) return { tone: 'default', text: 'No recent reports' };
  return { tone: 'success', text: 'Clear' };
}

/**
 * Very small concentrations (mercury is limited in millionths of a mg/L) read in ng/L instead.
 * @param {number} limit a representative value for the row (its limit)
 * @param {string} unit
 */
export function displayScale(limit, unit) {
  if (unit === 'mg/L' && Number.isFinite(limit) && Math.abs(limit) > 0 && Math.abs(limit) < 0.001) return { factor: 1e6, unit: 'ng/L' };
  return { factor: 1, unit };
}

/** A value with its unit, in the display scale for that unit. @param {number | null} v @param {string} unit @param {number} [ref] */
export function amount(v, unit, ref = v ?? 0) {
  const sc = displayScale(ref, unit);
  return `${formatValue(v === null || v === undefined ? null : v * sc.factor)} ${sc.unit}`;
}

export { monthLabel, quarterLabel };
