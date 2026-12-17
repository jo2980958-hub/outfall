// The sign-off decision as plain data in, plain sentences out. No Forge imports: the validator,
// the panel, the mock bridge and the tests all run this same code.
import { missing24h, UPSET } from './record-checks.js';

const CITE_24H = '40 CFR 122.41(l)(6)';

/** "a", "a and b", "a, b and c" @param {string[]} list */
function and(list) {
  return list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/**
 * @typedef {{ key: string, done: boolean, phonedOn?: string, writtenOn?: string, reference?: string, deleted?: boolean }} Report24hState
 */

/**
 * A failed Jira read of one work item. Only a 404 means the item is gone; a rate limit, a server
 * error or a timeout says nothing about it, so the guard must not treat it as done.
 * @param {unknown} e the error thrown by the read
 */
export function failedRead(e) {
  if (/** @type {any} */ (e)?.status === 404) return { summary: '(deleted)', status: 'Deleted', done: true, duedate: null };
  return { summary: '(could not be read)', status: 'Unreadable', done: false, duedate: null, unreadable: true };
}

/**
 * The guard's inputs from the month's items and their live status.
 * @param {{ issue_key: string, kind: string, outfall?: string, parameter?: string, cause?: string, note?: string, phoned_on?: string, written_on?: string, report_ref?: string }[]} items
 * @param {Map<string, { status: string, done: boolean, unreadable?: boolean }>} status
 * @param {Map<string, string>} [owed] owed24h(): a 24-hour report no longer owed (its upset cause was
 *   changed) stops blocking; without it every 24-hour item counts
 */
export function guardInputs(items, status, owed = undefined) {
  const gone = (i) => status.get(i.issue_key)?.status === 'Deleted';
  const unreadable = items.filter((i) => (i.kind === '24h' || i.kind === 'over') && status.get(i.issue_key)?.unreadable).map((i) => ({ key: i.issue_key }));
  // a deleted item still blocks: the 24-hour report is still owed and the value is still over. Its
  // record (dates and reference, or cause and note) is written from the monthly report instead
  const reports24h = items.filter((i) => i.kind === '24h' && (!owed || owed.has(`${i.outfall}|${i.parameter}`))).map((i) => ({ key: i.issue_key, done: Boolean(status.get(i.issue_key)?.done),
    phonedOn: i.phoned_on || '', writtenOn: i.written_on || '', reference: i.report_ref || '', ...(gone(i) ? { deleted: true } : {}) }));
  const noCause = items.filter((i) => i.kind === 'over' && !(i.cause && i.note)).map((i) => ({ key: i.issue_key }));
  return { reports24h, noCause, unreadable };
}

/** Is a month row a daily or instantaneous maximum? Mirrors reports/assess.js isMaximum. @param {{ stat: string }} r */
export const isMaximumRow = (r) => /(daily|inst)\s*(mx|max)/i.test(r.stat || '');

/**
 * The values an item is about: every value over its limit for the pollutant and outfall; for a
 * 24-hour report, the broken maxima ("DAILY MX", "INST MAX"), or every over value when none is a
 * maximum (an upset).
 * @param {{ kind: string, outfall: string, parameter: string }} row
 * @param {{ outfall: string, parameter: string, stat: string, over: boolean }[]} rows the month's values (guard/packet.js monthRows)
 */
export function itemValues(row, rows) {
  const over = rows.filter((r) => r.outfall === row.outfall && r.parameter === row.parameter && r.over);
  if (row.kind !== '24h') return over;
  const maxima = over.filter(isMaximumRow);
  return maxima.length ? maxima : over;
}

/**
 * The pollutants and outfalls ("outfall|parameter") whose 24-hour report is owed this month, by the
 * app's own rule (40 CFR 122.41(l)(6)(ii)): a broken maximum on a pollutant listed for 24-hour
 * reporting (C), or a value over its limit whose cause is a treatment upset (B). Pure.
 * @param {{ outfall: string, parameter: string, stat: string, over: boolean }[]} rows
 * @param {{ kind: string, outfall?: string, parameter?: string, cause?: string }[]} items
 * @param {string[]} list24h
 * @returns {Map<string, 'listed' | 'upset'>}
 */
export function owed24h(rows, items, list24h) {
  const out = new Map();
  for (const r of rows) if (r.over && isMaximumRow(r) && list24h.includes(r.parameter)) out.set(`${r.outfall}|${r.parameter}`, 'listed');
  for (const i of items) if (i.kind === 'over' && i.cause === UPSET && !out.has(`${i.outfall}|${i.parameter}`)) out.set(`${i.outfall}|${i.parameter}`, 'upset');
  return out;
}

/**
 * The work items a month's values call for that Outfall has no record of: an over-the-limit item
 * for every pollutant and outfall with a value over its limit, and a 24-hour report wherever one is
 * owed (owed24h). A deleted item still counts as opened (it blocks on its own). Pure.
 * @param {{ outfall: string, parameter: string, name: string, stat: string, over: boolean }[]} rows the month's values (guard/packet.js monthRows)
 * @param {{ kind: string, outfall?: string, parameter?: string, cause?: string }[]} items the month's items
 * @param {string[]} list24h
 * @returns {{ kind: 'over' | '24h', outfall: string, parameter: string, name: string, upset?: boolean }[]}
 */
export function missingItems(rows, items, list24h) {
  const have = new Set(items.map((i) => `${i.kind}|${i.outfall}|${i.parameter}`));
  const owed = owed24h(rows, items, list24h);
  const out = new Map();
  for (const r of rows) {
    if (!r.over) continue;
    const at = `${r.outfall}|${r.parameter}`;
    const need = [/** @type {const} */ ('over'), ...(owed.has(at) ? [/** @type {const} */ ('24h')] : [])];
    for (const kind of need) {
      const k = `${kind}|${at}`;
      if (!have.has(k) && !out.has(k)) out.set(k, { kind, outfall: r.outfall, parameter: r.parameter, name: r.name, ...(kind === '24h' && owed.get(at) === 'upset' ? { upset: true } : {}) });
    }
  }
  return [...out.values()];
}

/** @param {{ kind: string, outfall: string, name: string, upset?: boolean }} m */
function missingSentence(m) {
  if (m.kind === 'over') return `${m.name} at outfall ${m.outfall} is over its limit but has no over-the-limit work item. Add the month's report again to open it`;
  if (m.upset) return `${m.name} at outfall ${m.outfall} broke its limit in a treatment upset, which needs a 24-hour report, and none is on file. Save its cause again to open one`;
  return `${m.name} at outfall ${m.outfall} broke a maximum listed for 24-hour reporting but has no 24-hour report on file. Add the month's report again to open it`;
}

/** @param {{ key: string }[]} unreadable */
function unreadableSentence(unreadable) {
  return `Outfall couldn't read ${and(unreadable.map((i) => i.key))} just now, so it can't confirm this report is ready. Try again in a minute`;
}

/**
 * Every reason the month cannot be signed off yet, one sentence each, without the citation.
 * @param {Report24hState[]} reports24h the month's 24-hour reports
 * @param {{ key: string }[]} noCause over-the-limit items without a cause and note
 * @param {{ key: string }[]} [unreadable] items Jira did not return just now
 * @param {ReturnType<typeof missingItems>} [missing] items the month's values call for that were never opened
 * @returns {string[]}
 */
export function blockerList(reports24h, noCause, unreadable = [], missing = []) {
  if (unreadable.length) return [unreadableSentence(unreadable)];
  const out = missing.map(missingSentence);
  for (const r of reports24h) {
    const missing = missing24h(r);
    if (missing.length && r.deleted) out.push(`24-hour report ${r.key} was deleted from Jira but is still owed: it is missing the ${and(missing)}`);
    else if (missing.length && !r.done) out.push(`24-hour report ${r.key} is missing the ${and(missing)}, and is still open`);
    else if (missing.length) out.push(`24-hour report ${r.key} is missing the ${and(missing)}`);
    else if (!r.done) out.push(`24-hour report ${r.key} is complete but still open`);
  }
  if (noCause.length) out.push(`${and(noCause.map((i) => i.key))} ${noCause.length === 1 ? 'needs' : 'need'} a cause and note`);
  return out;
}

/**
 * The validator's answer. Pure. Fails closed: any item Jira did not return refuses sign-off.
 * @param {Report24hState[]} reports24h
 * @param {{ key: string }[]} noCause
 * @param {{ key: string }[]} [unreadable]
 * @param {ReturnType<typeof missingItems>} [missing]
 * @returns {{ result: true } | { result: false, errorMessage: string }}
 */
export function decide(reports24h, noCause, unreadable = [], missing = []) {
  if (unreadable.length) return { result: false, errorMessage: `${unreadableSentence(unreadable)}.` };
  const list = blockerList(reports24h, noCause, [], missing);
  if (!list.length) return { result: true };
  const cite = list.some((b) => b.startsWith('24-hour') || b.includes('24-hour report on file')) ? ` 24-hour reports: ${CITE_24H}.` : '';
  return { result: false, errorMessage: `Outfall: sign-off refused. ${list.join('. ')}.${cite} Fill these in on the Outfall panel of this work item.` };
}

/**
 * Which work items the guard checks. Outfall's own table says what an item is; the issue property
 * (which moves with the issue) covers a report whose row can't be found. Anything that is not a
 * monthly report passes, even when Outfall's table can't be read, so closing a 24-hour report or
 * an item in a shared workflow never waits on Outfall.
 * @param {{ rowKind?: string|null, sqlFailed?: boolean, propKind?: string|null, propFailed?: boolean }} r
 * @returns {'check'|'pass'|'unreadable'|'missing'}
 */
export function guardRoute({ rowKind = null, sqlFailed = false, propKind = null, propFailed = false }) {
  if (rowKind) return rowKind === 'report' ? 'check' : 'pass';
  if (sqlFailed) return propKind === 'report' || propFailed ? 'unreadable' : 'pass';
  if (propKind === 'report') return 'missing';
  return 'pass';
}
