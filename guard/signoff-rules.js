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
 * Every reason the month cannot be signed off yet, one sentence each, without the citation.
 * @param {Report24hState[]} reports24h the month's 24-hour reports
 * @param {{ key: string }[]} noCause over-the-limit items without a cause and note
 * @returns {string[]}
 */
export function blockerList(reports24h, noCause) {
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
 * The validator's answer. Pure.
 * @param {Report24hState[]} reports24h
 * @param {{ key: string }[]} noCause
 * @returns {{ result: true } | { result: false, errorMessage: string }}
 */
export function decide(reports24h, noCause) {
  const list = blockerList(reports24h, noCause);
  if (!list.length) return { result: true };
  const cite = list.some((b) => b.startsWith('24-hour')) ? ` 24-hour reports: ${CITE_24H}.` : '';
  return { result: false, errorMessage: `Outfall: sign-off refused. ${list.join('. ')}.${cite} Fill these in on the Outfall panel of this work item.` };
}
