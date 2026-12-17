// The certification packet for a signed-off month: the signatory's statement from 40 CFR
// 122.22(d), every value against its limit, the 24-hour reports on file, each cause with its note
// and who chose it, and the audit hash.
// Written to Confluence when Outfall is installed there; always downloadable from Jira.
import { rule } from '../rules/rule-book.js';
import { writtenLate, WRITTEN_DAYS } from './record-checks.js';
import { isOver, overPercent, isQualifier } from '../engine/limits.js';
import { monthIndex, monthLabel } from '../engine/calendar.js';
import { titleCase, pollutantName, formatValue } from '../strip/words.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Every value a month holds: what an added report carried (concentration and load alike), else
 * the one value per limit EPA's records keep. Pure.
 * @param {any} permit bundle-shaped permit, with `reported` when months were added
 * @param {string} month "YYYY-MM"
 */
export function monthValues(permit, month) {
  const reported = (permit.reported || []).filter((v) => v[1] === month);
  const has = new Set(reported.map((v) => v[0]));
  return [...permit.values.filter((v) => v[1] === month && !has.has(v[0])), ...reported];
}

/**
 * A month's values against their limits, worst first within each outfall. Pure.
 * @param {any} permit bundle-shaped permit
 * @param {string} month "YYYY-MM"
 */
export function monthRows(permit, month) {
  const rows = [];
  for (const v of monthValues(permit, month)) {
    const l = permit.limits[v[0]];
    const L = v[7] ?? l.limit;
    const q = v[8] || l.qualifier;
    const over = v[2] !== null && !v[3] && isQualifier(q) ? isOver(q, L, v[2]) : false;
    // the value's own unit: a concentration and a load can share one limit series
    rows.push({ outfall: l.outfall, parameter: l.parameter, name: pollutantName(l.name), stat: l.monthlyAvg ? 'monthly average' : (l.statDesc || '').toLowerCase(),
      value: v[2], nodi: v[3], limit: L, qualifier: q, unit: v[9] || l.unit, over, pct: over ? overPercent(q, L, v[2]) : null });
  }
  return rows.sort((a, b) => a.outfall.localeCompare(b.outfall) || Number(b.over) - Number(a.over) || a.name.localeCompare(b.name));
}

/**
 * @typedef {{ key: string, kind: string, summary: string, status: string, cause?: string, note?: string, causeBy?: string,
 *   causeAt?: string, phonedOn?: string, writtenOn?: string, reference?: string, recordBy?: string }} PacketItem
 */

/**
 * Everything the packet states, as plain data. Pure.
 * @param {any} permit bundle-shaped permit (after the month was added)
 * @param {string} month "YYYY-MM"
 * @param {{ items: PacketItem[], signedBy: string, signedAt: string, auditHash: string, monthsToFlag: number }} ctx
 *   signedBy is '' before sign-off, which makes the packet a draft
 */
export function packetData(permit, month, ctx) {
  const rows = monthRows(permit, month);
  const statement = rule('certification');
  const draft = !ctx.signedBy;
  return {
    title: `${draft ? 'Draft packet' : 'Certification packet'} · ${monthLabel(monthIndex(month))} · ${permit.npdes}`, draft,
    permit: { npdes: permit.npdes, name: titleCase(permit.name), city: permit.city, state: permit.state },
    month, monthLabel: monthLabel(monthIndex(month)), rows,
    overCount: rows.filter((r) => r.over).length,
    reports24h: ctx.items.filter((i) => i.kind === '24h'),
    causes: ctx.items.filter((i) => i.kind === 'over'),
    statement: statement.quote, statementCitation: statement.citation, statementSha256: statement.quoteSha256,
    signedBy: ctx.signedBy, signedAt: ctx.signedAt, auditHash: ctx.auditHash, monthsToFlag: ctx.monthsToFlag,
  };
}

/** Confluence storage format (XHTML subset). @param {ReturnType<typeof packetData>} d */
export function packetStorage(d) {
  const valueRows = d.rows.map((r) => `<tr><td>${esc(r.outfall)}</td><td>${esc(r.name)}</td><td>${esc(r.stat)}</td>`
    + `<td>${r.value === null ? esc(r.nodi ? `no data (${r.nodi})` : '–') : esc(formatValue(r.value))}</td><td>${esc(r.qualifier)} ${esc(formatValue(r.limit))} ${esc(r.unit)}</td>`
    + `<td>${r.over ? `<strong>over by ${Math.round(r.pct)}%</strong>` : 'within'}</td></tr>`).join('');
  const list = (items, line) => (items.length ? `<ul>${items.map((i) => `<li>${line(i)}</li>`).join('')}</ul>` : '<p>None this month.</p>');
  const head = (i) => `${esc(i.key)}: ${esc(i.summary)} (${esc(i.status)})`;
  const filed = (i) => `${head(i)}. Phoned: ${esc(i.phonedOn || 'not recorded')}. Written report sent: ${esc(i.writtenOn || 'not recorded')}. `
    + `Reference: ${esc(i.reference || 'not recorded')}${i.recordBy ? `. Recorded by ${esc(i.recordBy)}` : ''}.`
    + (writtenLate(i) ? ` <strong>The written report went ${writtenLate(i) + WRITTEN_DAYS} days after the call; 40 CFR 122.41(l)(6)(i) allows ${WRITTEN_DAYS}.</strong>` : '');
  const cause = (i) => (i.cause
    ? `${head(i)}. Cause: <strong>${esc(i.cause)}</strong>. Note: ${esc(i.note || '')}. Chosen by ${esc(i.causeBy || 'unknown')}${i.causeAt ? ` on ${esc(String(i.causeAt).slice(0, 10))}` : ''}.`
    : `${head(i)}. No cause recorded.`);
  return [
    `<p><strong>${esc(d.permit.name)}</strong>, ${esc([d.permit.city, d.permit.state].filter(Boolean).join(', '))}. NPDES permit ${esc(d.permit.npdes)}. Monitoring period ${esc(d.monthLabel)}.</p>`,
    d.draft ? `<p><strong>Draft. Not signed off yet:</strong> this is what the certification packet will say if the month is signed off as it stands. Months`
      : `<p>Signed off in Jira by ${esc(d.signedBy)} at ${esc(d.signedAt)}. Months to EPA flag after this report: ${d.monthsToFlag >= 99 ? 'no recent data' : d.monthsToFlag}.</p>`,
    `<h2>Statement the signatory makes in NetDMR (${esc(d.statementCitation)})</h2><blockquote><p>${esc(d.statement)}</p></blockquote>`,
    `<h2>Every value against its limit (${d.rows.length} values, ${d.overCount} over)</h2>`,
    `<table><tbody><tr><th>Outfall</th><th>Pollutant</th><th>Statistic</th><th>Reported</th><th>Limit</th><th>Result</th></tr>${valueRows}</tbody></table>`,
    `<h2>24-hour reports on file (40 CFR 122.41(l)(6))</h2>${list(d.reports24h, filed)}`,
    `<h2>Values over a limit and their causes</h2>${list(d.causes, cause)}`,
    `<h2>Audit</h2><p>Audit-chain hash at sign-off: <code>${esc(d.auditHash)}</code>. Statement text SHA-256: <code>${esc(d.statementSha256)}</code>.</p>`,
  ].join('');
}

/** Standalone HTML file for download. @param {ReturnType<typeof packetData>} d */
export function packetHtml(d) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(d.title)}</title>
<style>body{font:15px/1.45 system-ui,sans-serif;max-width:860px;margin:32px auto;padding:0 16px;color:#1f2529}
h1{font-size:24px}h2{font-size:17px;margin-top:28px;border-bottom:2px solid #1f2529}table{border-collapse:collapse;width:100%}
td,th{border-bottom:1px solid #b9c5cd;padding:4px 6px;text-align:left;font-variant-numeric:tabular-nums}blockquote{margin:0;padding:8px 16px;border-left:4px solid #475467;background:#e3e8ee}
code{font-size:12px;word-break:break-all}</style></head><body><h1>${esc(d.title)}</h1>${packetStorage(d)}</body></html>`;
}
