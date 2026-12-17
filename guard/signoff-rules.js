// The sign-off decision as plain data in, plain sentences out. No Forge imports: the validator,
// the panel, the mock bridge and the tests all run this same code.
import { missing24h } from './record-checks.js';

const CITE_24H = '40 CFR 122.41(l)(6)';

/** "a", "a and b", "a, b and c" @param {string[]} list */
function and(list) {
  return list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/**
 * @typedef {{ key: string, done: boolean, phonedOn?: string, writtenOn?: string, reference?: string }} Report24hState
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
 * @param {{ issue_key: string, kind: string, cause?: string, note?: string, phoned_on?: string, written_on?: string, report_ref?: string }[]} items
 * @param {Map<string, { status: string, done: boolean, unreadable?: boolean }>} status
 */
export function guardInputs(items, status) {
  const gone = (i) => status.get(i.issue_key)?.status === 'Deleted';
  const unreadable = items.filter((i) => (i.kind === '24h' || i.kind === 'over') && status.get(i.issue_key)?.unreadable).map((i) => ({ key: i.issue_key }));
  // a deleted 24-hour report no longer blocks anything; a deleted over-the-limit item still does,
  // because the value is still over: its cause is recorded from the monthly report instead
  const reports24h = items.filter((i) => i.kind === '24h' && !gone(i)).map((i) => ({ key: i.issue_key, done: Boolean(status.get(i.issue_key)?.done),
    phonedOn: i.phoned_on || '', writtenOn: i.written_on || '', reference: i.report_ref || '' }));
  const noCause = items.filter((i) => i.kind === 'over' && !(i.cause && i.note)).map((i) => ({ key: i.issue_key }));
  return { reports24h, noCause, unreadable };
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
 * @returns {string[]}
 */
export function blockerList(reports24h, noCause, unreadable = []) {
  if (unreadable.length) return [unreadableSentence(unreadable)];
  const out = [];
  for (const r of reports24h) {
    const missing = missing24h(r);
    if (missing.length && !r.done) out.push(`24-hour report ${r.key} is missing the ${and(missing)}, and is still open`);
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
 * @returns {{ result: true } | { result: false, errorMessage: string }}
 */
export function decide(reports24h, noCause, unreadable = []) {
  if (unreadable.length) return { result: false, errorMessage: `${unreadableSentence(unreadable)}.` };
  const list = blockerList(reports24h, noCause);
  if (!list.length) return { result: true };
  const cite = list.some((b) => b.startsWith('24-hour')) ? ` 24-hour reports: ${CITE_24H}.` : '';
  return { result: false, errorMessage: `Outfall: sign-off refused. ${list.join('. ')}.${cite} Fill these in on the Outfall panel of this work item.` };
}
