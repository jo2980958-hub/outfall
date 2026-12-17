// Teamwork Graph connector: publishes every permit Outfall holds, with months to EPA flag and
// EPA's latest code, so Rovo search can answer "which outfalls are one month from EPA's flag?".
// The connection is made by an org admin in Atlassian Administration; we keep its id.
import { kvs } from '@forge/kvs';
import { graph } from '@forge/teamwork-graph';
import { boardRows } from '../permits/store.js';
import { titleCase, pollutantName, quarterLabel } from '../strip/words.js';

/** Standalone wording for search results, where the app's context isn't on screen. @param {number} n */
function graphPhrase(n) {
  if (n === 0) return "EPA's six-month count met";
  if (n >= 99) return 'no recent reports';
  return `${n} bad month${n === 1 ? '' : 's'} from EPA's six-month count`;
}
import { monthLabel, monthIndex } from '../engine/calendar.js';

const KEY = 'graph-connection';

/** One graph object for one permit. Pure. */
export function graphObject(r, now = new Date()) {
  const where = [r.city, r.state].filter(Boolean).join(', ');
  const text = `${titleCase(r.name)} (${where}), NPDES permit ${r.npdes}: ${graphPhrase(r.monthsToFlag)} as of ${monthLabel(monthIndex(r.asOf))}`
    + `${r.driverName ? `, closest limit ${pollutantName(r.driverName)} at outfall ${r.driverOutfall}` : ''}. `
    + `EPA's latest quarterly code: ${r.epaLastFlag || 'none'}${r.epaLastQuarter ? ` (${quarterLabel(r.epaLastQuarter)})` : ''}.`;
  return {
    schemaVersion: '1.0',
    id: `outfall-${r.npdes}`,
    updateSequenceNumber: now.getTime(),
    displayName: `${titleCase(r.name)} · ${graphPhrase(r.monthsToFlag)}`,
    description: text,
    url: `https://echo.epa.gov/detailed-facility-report?fid=${r.npdes}`,
    createdAt: now.toISOString(),
    lastUpdatedAt: now.toISOString(),
    permissions: [{ accessControls: [{ principals: [{ type: 'ATLASSIAN_WORKSPACE' }] }] }],
    'atlassian:document': { type: { category: 'OTHER', mimeType: 'text/plain' }, content: { mimeType: 'text/plain', text } },
  };
}

export async function syncGraph() {
  const conn = await kvs.get(KEY);
  if (!conn?.connectionId) return { synced: 0, reason: 'no connection yet' };
  const rows = await boardRows();
  let synced = 0;
  let failed = 0;
  for (let i = 0; i < rows.length; i += 100) {
    const batch = rows.slice(i, i + 100);
    const res = await graph.setObjects({ objects: batch.map((r) => graphObject(r)), connectionId: conn.connectionId });
    // a batch Teamwork Graph refused is not synced
    if (res && res.success === false) {
      failed += batch.length;
      console.log('graph setObjects', JSON.stringify(res).slice(0, 400));
    } else synced += batch.length;
  }
  return failed ? { synced, failed } : { synced };
}

export async function validateConnection() {
  return { success: true };
}

export async function onConnectionChange(req) {
  await kvs.set(KEY, { connectionId: req.connectionId, action: req.action, at: Date.now() });
  if (req.action === 'DELETED') return { success: true };
  try { await syncGraph(); } catch (e) { console.log(`graph sync failed: ${e}`); }
  return { success: true };
}
