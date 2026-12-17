// What a person may write into Outfall's record of a month: the cause of a value over its limit
// (with a one-line note) and the 24-hour report on file. Pure, so the page, the resolvers and the
// tests share one set of rules.
import { monthIndex, monthLabel } from '../engine/calendar.js';

export const CAUSES = [
  'Treatment upset',
  'Equipment or power failure',
  'Storm or high inflow',
  'Industrial user discharge',
  'Sampling or lab error',
  'Limit changed this month',
  'Under investigation',
];

/** An upset that breaks a limit is reported within 24 hours (40 CFR 122.41(l)(6)(ii)(B)). */
export const UPSET = 'Treatment upset';

export const NOTE_MIN = 5;
export const NOTE_MAX = 500;
export const REFERENCE_MAX = 120;

/** @param {unknown} cause */
export function checkCause(cause) {
  if (!CAUSES.includes(String(cause))) throw new Error('Pick one of the listed causes.');
  return String(cause);
}

/** The note that goes with a cause; returns it trimmed. @param {unknown} note */
export function checkNote(note) {
  const text = String(note ?? '').trim().replace(/\s+/g, ' ');
  if (text.length < NOTE_MIN) throw new Error('Add a short note on what happened (a few words is enough).');
  if (text.length > NOTE_MAX) throw new Error(`Keep the note under ${NOTE_MAX} characters.`);
  return text;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "2026-09-31" is not a day. @param {string} s */
function isDay(s) {
  const m = DAY.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

/**
 * @typedef {{ phonedOn: string, writtenOn: string, reference: string }} Record24h
 */

/**
 * Check what someone typed into the 24-hour record. Blank fields are allowed (the record can be
 * filled in as the calls and letters happen); what is filled in must make sense.
 * @param {{ phonedOn?: unknown, writtenOn?: unknown, reference?: unknown }} input
 * @param {{ month: string, today: string }} when month of the breach "YYYY-MM", today "YYYY-MM-DD"
 * @returns {Record24h}
 */
export function check24hRecord(input, { month, today }) {
  const phonedOn = String(input?.phonedOn ?? '').trim();
  const writtenOn = String(input?.writtenOn ?? '').trim();
  const reference = String(input?.reference ?? '').trim().replace(/\s+/g, ' ');
  const first = `${month}-01`;
  for (const [day, what] of [[phonedOn, 'date phoned'], [writtenOn, 'date the written report went']]) {
    if (!day) continue;
    if (!isDay(day)) throw new Error(`The ${what} is not a date. Use the date picker or YYYY-MM-DD.`);
    if (day < first) throw new Error(`The ${what} is before ${monthLabel(monthIndex(month))}, the month of the breach.`);
    if (day > today) throw new Error(`The ${what} is in the future.`);
  }
  if (phonedOn && writtenOn && writtenOn < phonedOn) throw new Error('The written report cannot have gone before the phone call.');
  if (reference.length > REFERENCE_MAX) throw new Error(`Keep the reference under ${REFERENCE_MAX} characters.`);
  return { phonedOn, writtenOn, reference };
}

/** The written report is due within 5 days (40 CFR 122.41(l)(6)(i)). */
export const WRITTEN_DAYS = 5;

/**
 * Days between the phone call and the written report beyond the 5 allowed, 0 when on time or not
 * yet known. A late report can't be undone, so this is stated in the record, not refused.
 * @param {Partial<Record24h> | null | undefined} rec
 */
export function writtenLate(rec) {
  if (!rec?.phonedOn || !rec?.writtenOn || !isDay(rec.phonedOn) || !isDay(rec.writtenOn)) return 0;
  const days = (Date.parse(`${rec.writtenOn}T00:00:00Z`) - Date.parse(`${rec.phonedOn}T00:00:00Z`)) / 86400000;
  return Math.max(0, days - WRITTEN_DAYS);
}

/**
 * What a 24-hour record still lacks, in words, in the order the form asks for them.
 * @param {Partial<Record24h> | null | undefined} rec
 */
export function missing24h(rec) {
  const out = [];
  if (!rec?.phonedOn) out.push('phone date');
  if (!rec?.writtenOn) out.push('written date');
  if (!rec?.reference) out.push('reference');
  return out;
}
