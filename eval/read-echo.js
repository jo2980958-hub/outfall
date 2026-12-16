// Streams EPA ECHO CSV files (gzip) and turns DMR rows into the engine's inputs.
// Row filters follow data-pipeline/s1_multiyear.py line for line: enforceable limits only,
// a number on both sides, no NODI code, a known limit qualifier, months inside the fiscal
// years loaded. Series are keyed permit / outfall / parameter / location / statistical base,
// as the oracle keys them; a seasonal limit change stays in the same series, so each reading
// carries the limit in force when it was reported.

import { createReadStream } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { isQualifier, isOver } from '../engine/limits.js';
import { monthIndexFromEcho } from '../engine/calendar.js';
import { pyFloat } from './py-compat.js';

/**
 * Split one CSV record into fields the way Python's csv module (excel dialect) does.
 * @param {string} rec
 * @returns {string[]}
 */
export function splitRecord(rec) {
  /** @type {string[]} */
  const out = [];
  let i = 0;
  const n = rec.length;
  for (;;) {
    if (rec.charCodeAt(i) === 34) {
      // quoted field; "" is a literal quote; text after the closing quote is kept, as Python does
      let val = '';
      i++;
      for (;;) {
        const q = rec.indexOf('"', i);
        if (q === -1) { val += rec.slice(i); i = n; break; }
        val += rec.slice(i, q);
        if (rec.charCodeAt(q + 1) === 34) { val += '"'; i = q + 2; continue; }
        i = q + 1;
        break;
      }
      const c = rec.indexOf(',', i);
      if (c === -1) { out.push(val + rec.slice(i)); return out; }
      out.push(val + rec.slice(i, c));
      i = c + 1;
    } else {
      const c = rec.indexOf(',', i);
      if (c === -1) { out.push(rec.slice(i)); return out; }
      out.push(rec.slice(i, c));
      i = c + 1;
    }
  }
}

/** @param {string} s */
function quotesIn(s) {
  let k = 0;
  for (let i = s.indexOf('"'); i !== -1; i = s.indexOf('"', i + 1)) k++;
  return k;
}

/**
 * Records of a CSV file (gzip when the name ends .gz), as field arrays. Line ends are
 * normalised (\r\n, \r -> \n) as Python's text mode does; quoted fields may span lines.
 * Blank lines are skipped, as csv.DictReader skips them.
 * @param {string} file
 * @param {{ encoding?: 'utf-8' | 'latin1' }} [opts]
 * @returns {AsyncGenerator<string[]>}
 */
export async function* csvRecords(file, opts = {}) {
  const raw = createReadStream(file, { highWaterMark: 1 << 20 });
  const stream = file.endsWith('.gz') ? raw.pipe(createGunzip()) : raw;
  const dec = new TextDecoder(opts.encoding ?? 'utf-8');
  let buf = '';
  let pending = '';
  let open = false; // inside a quoted field that spans lines
  /** @param {string} line @returns {string[] | null} */
  const take = (line) => {
    const rec = pending ? `${pending}\n${line}` : line;
    if ((quotesIn(line) & 1) === 1) open = !open;
    if (open) { pending = rec; return null; }
    pending = '';
    return rec === '' ? null : splitRecord(rec);
  };
  for await (const chunk of stream) {
    buf += dec.decode(chunk, { stream: true });
    buf = buf.replace(/\r\n?/g, '\n');
    let start = 0;
    for (let nl = buf.indexOf('\n'); nl !== -1; nl = buf.indexOf('\n', start)) {
      const f = take(buf.slice(start, nl));
      start = nl + 1;
      if (f) yield f;
    }
    buf = buf.slice(start);
  }
  buf += dec.decode();
  if (buf !== '' || pending !== '') {
    const f = take(buf.replace(/\r\n?/g, '\n'));
    if (f) yield f;
  }
}

/**
 * Records as objects keyed by the header row (csv.DictReader). Missing trailing fields are
 * undefined, as DictReader fills them with None.
 * @param {string} file
 * @param {{ encoding?: 'utf-8' | 'latin1' }} [opts]
 * @returns {AsyncGenerator<Record<string, string | undefined>>}
 */
export async function* csvRows(file, opts) {
  /** @type {string[] | null} */
  let head = null;
  for await (const f of csvRecords(file, opts)) {
    if (!head) { head = f; continue; }
    /** @type {Record<string, string | undefined>} */
    const o = {};
    for (let i = 0; i < head.length; i++) o[head[i]] = f[i];
    yield o;
  }
}

/**
 * The two reference lookups the engine needs: which statistical bases are monthly averages
 * (REF_STATISTICAL_BASE.STATISTICAL_BASE_MONTHLY_AVG = "A") and each parameter's pollutant
 * group (REF_PARAMETER.SNC_FLAG).
 * @param {string} refDir
 */
export async function loadRefs(refDir) {
  /** @type {Map<string, string>} */
  const monthlyAvg = new Map();
  for await (const r of csvRows(`${refDir}/REF_STATISTICAL_BASE.csv`)) {
    monthlyAvg.set(String(r.STATISTICAL_BASE_CODE), String(r.STATISTICAL_BASE_MONTHLY_AVG ?? ''));
  }
  /** @type {Map<string, string>} */
  const group = new Map();
  for await (const r of csvRows(`${refDir}/REF_PARAMETER.csv`)) {
    group.set(String(r.PARAMETER_CODE), String(r.SNC_FLAG ?? ''));
  }
  return { monthlyAvg, group };
}

/**
 * @typedef {object} PermitInput
 * @property {import('../engine/permit.js').LimitDef[]} limits
 * @property {import('../engine/permit.js').Reading[]} readings
 */

/**
 * @typedef {object} E90Counts single-value check against EPA's E90 code (snc.py definitions)
 * @property {number} tp ours over, EPA E90
 * @property {number} fp ours over, no E90
 * @property {number} fn ours within, E90
 * @property {number} tn
 * @property {number} e90WithoutValue E90 rows with no number, a NODI code or no limit
 * @property {number} unknownQualifier
 */

/**
 * Read DMR files into per-permit engine inputs.
 * @param {object} a
 * @param {string[]} a.files  dmrs_fy<FY>_<ST>.csv.gz, oldest first
 * @param {{ monthlyAvg: Map<string, string>, group: Map<string, string> }} a.refs
 * @param {number} a.lo first month index kept (inclusive)
 * @param {number} a.hi last month index kept (inclusive)
 * @param {'utf-8' | 'latin1'} [a.encoding]
 */
export async function readDmrs({ files, refs, lo, hi, encoding }) {
  /** @type {Map<string, PermitInput>} */
  const permits = new Map();
  /** @type {Map<string, import('../engine/permit.js').LimitDef>} */
  const limitById = new Map();
  /** @type {E90Counts} */
  const e90 = { tp: 0, fp: 0, fn: 0, tn: 0, e90WithoutValue: 0, unknownQualifier: 0 };
  let rows = 0;
  let col = /** @type {Record<string, number> | null} */ (null);
  for (const file of files) {
    let first = true;
    for await (const f of csvRecords(file, { encoding })) {
      if (first) {
        first = false;
        col = Object.fromEntries(f.map((h, i) => [h, i]));
        continue;
      }
      rows++;
      const c = /** @type {Record<string, number>} */ (col);
      if (f[c.LIMIT_TYPE_CODE] !== 'ENF') continue;
      const v = pyFloat(f[c.DMR_VALUE_STANDARD_UNITS]);
      const L = pyFloat(f[c.LIMIT_VALUE_STANDARD_UNITS]);
      const nodi = f[c.NODI_CODE];
      const epa = f[c.VIOLATION_CODE] === 'E90';
      if (v === null || L === null || nodi) {
        if (epa) e90.e90WithoutValue++;
        continue;
      }
      const qualifier = f[c.LIMIT_VALUE_QUALIFIER_CODE] ?? '';
      if (!isQualifier(qualifier)) { e90.unknownQualifier++; continue; }
      const permit = f[c.EXTERNAL_PERMIT_NMBR] ?? '';
      const sb = f[c.STATISTICAL_BASE_CODE] ?? '';
      const parameter = f[c.PARAMETER_CODE] ?? '';
      const id = `${permit}|${f[c.PERM_FEATURE_NMBR]}|${parameter}|${f[c.MONITORING_LOCATION_CODE]}|${sb}`;
      let p = permits.get(permit);
      if (!p) { p = { limits: [], readings: [] }; permits.set(permit, p); }
      if (!limitById.has(id)) {
        /** @type {import('../engine/permit.js').LimitDef} */
        const def = {
          id,
          outfall: f[c.PERM_FEATURE_NMBR] ?? '',
          parameter,
          name: f[c.PARAMETER_DESC] ?? '',
          location: f[c.MONITORING_LOCATION_CODE] ?? '',
          monthlyAvg: refs.monthlyAvg.get(sb) === 'A',
          qualifier,
          limit: L,
          unit: f[c.STANDARD_UNIT_DESC] ?? '',
          group: refs.group.get(parameter) ?? '',
        };
        limitById.set(id, def);
        p.limits.push(def);
      }
      const month = monthIndexFromEcho(f[c.MONITORING_PERIOD_END_DATE] ?? '');
      const over = isOver(qualifier, L, v);
      if (over) { if (epa) e90.tp++; else e90.fp++; } else if (epa) e90.fn++; else e90.tn++;
      if (month < lo || month > hi) continue;
      p.readings.push({ limitId: id, month, value: v, qualifier, limit: L });
    }
  }
  return { rows, permits, e90 };
}

/**
 * EPA's quarterly compliance codes: "NPDES_ID|YEARQTR" -> HLRNC. A later row for the same
 * key replaces an earlier one, as the oracle's dict does.
 * @param {string} file
 * @param {'utf-8' | 'latin1'} [encoding]
 * @returns {Promise<Map<string, string>>}
 */
export async function readQncr(file, encoding) {
  /** @type {Map<string, string>} */
  const q = new Map();
  for await (const r of csvRows(file, { encoding })) {
    q.set(`${r.NPDES_ID}|${r.YEARQTR}`, /** @type {string} */ (r.HLRNC));
  }
  return q;
}
