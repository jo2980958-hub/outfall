// A month's results as CSV: the blank sheet Outfall hands out for a permit, and the parser that
// reads it back (or an ECHO / NetDMR-style export with EPA's column names). Pure.

const ECHO = {
  outfall: 'PERM_FEATURE_NMBR', parameter: 'PARAMETER_CODE', location: 'MONITORING_LOCATION_CODE',
  statistic: 'STATISTICAL_BASE_CODE', month: 'MONITORING_PERIOD_END_DATE', value: 'DMR_VALUE_STANDARD_UNITS',
  nodi: 'NODI_CODE', limit: 'LIMIT_VALUE_STANDARD_UNITS', qualifier: 'LIMIT_VALUE_QUALIFIER_CODE', permit: 'EXTERNAL_PERMIT_NMBR',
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

/**
 * The blank sheet for a permit's next month: one row per limit, value left empty.
 * @param {any} permit bundle-shaped permit
 * @param {string} month "YYYY-MM"
 */
export function blankSheet(permit, month) {
  const lines = [SHEET.join(',')];
  for (const l of permit.limits) {
    lines.push([l.outfall, l.parameter, l.location, l.statBase, l.name, `${l.qualifier} ${l.limit}`, l.unit, month, '', ''].map(cell).join(','));
  }
  return `${lines.join('\n')}\n`;
}

/** "09/30/2026" or "2026-09" or "2026-09-30" -> "2026-09". @param {string} s */
export function monthOf(s) {
  const t = String(s || '').trim();
  let m = t.match(/^(\d{1,2})\/\d{1,2}\/(\d{4})$/);
  if (m) return `${m[2]}-${m[1].padStart(2, '0')}`;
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
  const rows = [];
  const skipped = [];
  for (let i = 1; i < lines.length; i++) {
    const f = splitCsv(lines[i]);
    const get = (k) => (col(k) >= 0 ? String(f[col(k)] ?? '').trim() : '');
    if (echo && col('permit') >= 0 && get('permit') && get('permit') !== permit.npdes) { skipped.push({ line: i + 1, reason: `another permit (${get('permit')})` }); continue; }
    const location = get('location') || '1';
    const id = `${permit.npdes}/${get('outfall')}/${get('parameter')}/${location}/${get('statistic')}`;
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
    }
    rows.push(row);
  }
  const months = [...new Set(rows.map((r) => r.month))];
  if (months.length > 1) return { rows: [], skipped: [{ line: 1, reason: `one month per report, found ${months.join(', ')}` }], month: '' };
  return { rows, skipped, month: months[0] || '' };
}
