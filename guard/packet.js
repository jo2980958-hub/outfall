// The certification packet for a signed-off month: the signatory's statement from 40 CFR
// 122.22(d), every value against its limit, the 24-hour reports and causes, and the audit hash.
// Written to Confluence when Outfall is installed there; always downloadable from Jira.
import { rule } from '../rules/rule-book.js';
import { isOver, overPercent, isQualifier } from '../engine/limits.js';
import { monthIndex, monthLabel } from '../engine/calendar.js';
import { titleCase, pollutantName, formatValue } from '../strip/words.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Everything the packet states, as plain data. Pure.
 * @param {any} permit bundle-shaped permit (after the month was added)
 * @param {string} month "YYYY-MM"
 * @param {{ items: { key: string, kind: string, summary: string, status: string, cause?: string }[], signedBy: string, signedAt: string, auditHash: string, monthsToFlag: number }} ctx
 */
export function packetData(permit, month, ctx) {
  const rows = [];
  for (const v of permit.values) {
    if (v[1] !== month) continue;
    const l = permit.limits[v[0]];
    const L = v[7] ?? l.limit;
    const q = v[8] || l.qualifier;
    const over = v[2] !== null && !v[3] && isQualifier(q) ? isOver(q, L, v[2]) : false;
    rows.push({ outfall: l.outfall, name: pollutantName(l.name), stat: l.monthlyAvg ? 'monthly average' : (l.statDesc || '').toLowerCase(),
      value: v[2], nodi: v[3], limit: L, qualifier: q, unit: l.unit, over, pct: over ? overPercent(q, L, v[2]) : null });
  }
  rows.sort((a, b) => a.outfall.localeCompare(b.outfall) || Number(b.over) - Number(a.over) || a.name.localeCompare(b.name));
  const statement = rule('certification');
  return {
    title: `Certification packet · ${monthLabel(monthIndex(month))} · ${permit.npdes}`,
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
  const items = (list, empty) => (list.length
    ? `<ul>${list.map((i) => `<li>${esc(i.key)}: ${esc(i.summary)} (${esc(i.status)}${i.cause ? `; cause: ${esc(i.cause)}` : ''})</li>`).join('')}</ul>`
    : `<p>${esc(empty)}</p>`);
  return [
    `<p><strong>${esc(d.permit.name)}</strong>, ${esc([d.permit.city, d.permit.state].filter(Boolean).join(', '))}. NPDES permit ${esc(d.permit.npdes)}. Monitoring period ${esc(d.monthLabel)}.</p>`,
    `<p>Signed off in Jira by ${esc(d.signedBy)} at ${esc(d.signedAt)}. Months to EPA flag after this report: ${d.monthsToFlag >= 99 ? 'no recent data' : d.monthsToFlag}.</p>`,
    `<h2>Statement the signatory makes in NetDMR (${esc(d.statementCitation)})</h2><blockquote><p>${esc(d.statement)}</p></blockquote>`,
    `<h2>Every value against its limit (${d.rows.length} values, ${d.overCount} over)</h2>`,
    `<table><tbody><tr><th>Outfall</th><th>Pollutant</th><th>Statistic</th><th>Reported</th><th>Limit</th><th>Result</th></tr>${valueRows}</tbody></table>`,
    `<h2>24-hour reports (40 CFR 122.41(l)(6))</h2>${items(d.reports24h, 'None this month.')}`,
    `<h2>Values over a limit and their causes</h2>${items(d.causes, 'None this month.')}`,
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
