// A month's results as CSV: the blank sheet Outfall hands out for a permit, and the parser that
// reads it back (or an ECHO / NetDMR-style export with EPA's column names). Pure.

const ECHO = {
  outfall: 'PERM_FEATURE_NMBR', parameter: 'PARAMETER_CODE', location: 'MONITORING_LOCATION_CODE',
  statistic: 'STATISTICAL_BASE_CODE', month: 'MONITORING_PERIOD_END_DATE', value: 'DMR_VALUE_STANDARD_UNITS',
  nodi: 'NODI_CODE', limit: 'LIMIT_VALUE_STANDARD_UNITS', qualifier: 'LIMIT_VALUE_QUALIFIER_CODE', permit: 'EXTERNAL_PERMIT_NMBR',
  unit: 'STANDARD_UNIT_DESC',
};
const SHEET = ['outfall', 'parameter', 'location', 'statistic', 'pollutant', 'limit', 'unit', 'month', 'value', 'nodi'];

/** Split one CSV line, honouring double quotes. @param {string} line */
export function splitCsv(line) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out;
}

const cell = (s) => (/[",\n]/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s));

/** A limit as the sheet prints it: seven significant figures, so 22.69999981 reads 22.7. */
const sheetNumber = (x) => String(Number(Number(x).toPrecision(7)));

/**
 * The limits in force for one limit series in a month, one per unit. A permit's monthly-average
 * series often carries a concentration (mg/L) and a load (kg/d), and many limits change with the
 * season. Each unit takes, in order: the limit EPA recorded for the same calendar month in the
 * latest earlier year; the permit's own limit, when it is in that unit; the unit's latest limit. Pure.
 * @param {any} permit bundle-shaped permit
 * @param {number} index position of the limit in permit.limits
 * @param {string} month "YYYY-MM"
 * @returns {{ limit: number, qualifier: string, unit: string }[]}
 */
export function limitsInForce(permit, index, month) {
  const l = permit.limits[index];
  const mm = month.slice(5);
  const sameMonth = new Map();
  const latest = new Map();
  for (const v of permit.values) {
    if (v[0] !== index || v[1] >= month || v[7] === null || v[7] === undefined || !Number.isFinite(Number(v[7]))) continue;
    const unit = v[9] || l.unit;
    if (!latest.has(unit) || v[1] > latest.get(unit)[1]) latest.set(unit, v);
    if (v[1].slice(5) === mm && (!sameMonth.has(unit) || v[1] > sameMonth.get(unit)[1])) sameMonth.set(unit, v);
  }
  const units = new Set([...latest.keys(), l.unit]);
  const out = [];
  for (const unit of units) {
    const v = sameMonth.get(unit);
    if (v) out.push({ limit: Number(v[7]), qualifier: v[8] || l.qualifier, unit });
    else if (unit === l.unit) out.push({ limit: l.limit, qualifier: l.qualifier, unit });
    else { const x = latest.get(unit); out.push({ limit: Number(x[7]), qualifier: x[8] || l.qualifier, unit }); }
  }
  return out.sort((a, b) => a.unit.localeCompare(b.unit));
}

/**
 * The blank sheet for a permit's next month: one row per limit and unit, with the limit in force
 * that month, value left empty.
 * @param {any} permit bundle-shaped permit
 * @param {string} month "YYYY-MM"
 */
export function blankSheet(permit, month) {
  const lines = [SHEET.join(',')];
  permit.limits.forEach((l, i) => {
    for (const f of limitsInForce(permit, i, month)) {
      lines.push([l.outfall, l.parameter, l.location, l.statBase, l.name, `${f.qualifier} ${sheetNumber(f.limit)}`, f.unit, month, '', ''].map(cell).join(','));
    }
  });
  return `${lines.join('\n')}\n`;
}

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const year = (y) => (y.length === 2 ? `20${y}` : y);

/**
 * "09/30/2026", "2026-09", "2026-09-30", and the forms a spreadsheet turns a month into after it opens
 * the sheet ("Sep-26", "Sep 2026", "9/2026", "9/30/26") -> "2026-09". @param {string} s
 */
export function monthOf(s) {
  const t = String(s || '').trim();
  let m = t.match(/^(\d{1,2})\/\d{1,2}\/(\d{4}|\d{2})$/);
  if (m) return `${year(m[2])}-${m[1].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[2]}-${m[1].padStart(2, '0')}`;
  m = t.match(/^([A-Za-z]{3})[a-z]*[-\s](\d{4}|\d{2})$/);
  if (m && MON[m[1].toLowerCase()]) return `${year(m[2])}-${String(MON[m[1].toLowerCase()]).padStart(2, '0')}`;
  m = t.match(/^(\d{4})-(\d{2})(-\d{2})?$/);
  if (m) return `${m[1]}-${m[2]}`;
  return '';
}

/**
 * Parse a report CSV for one permit into report rows the importer takes.
 * @param {string} text
 * @param {any} permit bundle-shaped permit
 * @returns {{ rows: any[], skipped: { line: number, reason: string }[], month: string }}
 */
export function parseReport(text, permit) {
  const lines = String(text).replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (lines.length < 2) return { rows: [], skipped: [{ line: 1, reason: 'no rows under the header' }], month: '' };
  const head = splitCsv(lines[0]).map((h) => h.trim());
  const echo = head.includes(ECHO.parameter);
  const col = (k) => head.indexOf(echo ? ECHO[k] : k);
  const need = ['outfall', 'parameter', 'statistic', 'month', 'value'];
  const missing = need.filter((k) => col(k) < 0);
  if (missing.length) return { rows: [], skipped: [{ line: 1, reason: `missing column ${missing.join(', ')}` }], month: '' };
  const ids = new Set(permit.limits.map((l) => l.id));
  const index = new Map(permit.limits.map((l, i) => [l.id, i]));
  const byId = new Map(permit.limits.map((l) => [l.id, l]));
  const rows = [];
  const skipped = [];
  for (let i = 1; i < lines.length; i++) {
    const f = splitCsv(lines[i]);
    const get = (k) => (col(k) >= 0 ? String(f[col(k)] ?? '').trim() : '');
    if (echo && col('permit') >= 0 && get('permit') && get('permit') !== permit.npdes) { skipped.push({ line: i + 1, reason: `another permit (${get('permit')})` }); continue; }
    const location = get('location') || '1';
    // a spreadsheet drops leading zeros ("001" -> "1", "00300" -> "300"): put them back before matching
    const pad = (v, n) => (/^\d+$/.test(v) ? v.padStart(n, '0') : v);
    const id = `${permit.npdes}/${pad(get('outfall'), 3)}/${pad(get('parameter'), 5)}/${location}/${get('statistic')}`;
    if (!ids.has(id)) { skipped.push({ line: i + 1, reason: `no such limit on ${permit.npdes}: outfall ${get('outfall')}, parameter ${get('parameter')}, statistic ${get('statistic')}` }); continue; }
    const month = monthOf(get('month'));
    if (!month) { skipped.push({ line: i + 1, reason: `month not readable: ${get('month')}` }); continue; }
    const raw = get('value');
    const nodi = get('nodi');
    if (raw === '' && !nodi) continue; // a blank line of the sheet: nothing reported
    const value = raw === '' ? null : Number(raw);
    if (raw !== '' && !Number.isFinite(value)) { skipped.push({ line: i + 1, reason: `value not a number: ${raw}` }); continue; }
    const row = { limitId: id, month, value, nodi };
    if (echo && col('limit') >= 0 && get('limit') !== '' && Number.isFinite(Number(get('limit')))) {
      row.limit = Number(get('limit'));
      if (get('qualifier')) row.qualifier = get('qualifier');
    } else if (!echo) {
      // the sheet's own limit column ("<= 1"), else the limit in force for the row's unit: a
      // concentration is never read against the load limit
      const unit = get('unit');
      const m = get('limit').match(/^(<=|>=|<|>|=)?\s*(-?\d+(?:\.\d+)?(?:e[-+]?\d+)?)$/i);
      const inForce = unit ? limitsInForce(permit, index.get(id), month).find((f) => f.unit === unit) : undefined;
      if (m) { row.limit = Number(m[2]); row.qualifier = m[1] || (inForce ? inForce.qualifier : byId.get(id).qualifier); } else if (inForce) { row.limit = inForce.limit; row.qualifier = inForce.qualifier; }
      if (unit) row.unit = unit;
    }
    // an ECHO export names each value's unit, so a concentration and its load stay apart
    if (echo && get('unit')) row.unit = get('unit');
    rows.push(row);
  }
  const months = [...new Set(rows.map((r) => r.month))];
  if (months.length > 1) return { rows: [], skipped: [{ line: 1, reason: `one month per report, found ${months.join(', ')}` }], month: '' };
  return { rows, skipped, month: months[0] || '' };
}
